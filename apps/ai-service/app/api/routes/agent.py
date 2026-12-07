import logging
from typing import Any, Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.agents.agent_graph import (
    ThreadNotFoundError,
    ThreadNotPausedError,
    get_pr_review_state,
    resume_pr_review_run,
    start_pr_review_run,
)
from app.core.security import verify_internal_api_key

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/api/agent",
    tags=["agent"],
    dependencies=[Depends(verify_internal_api_key)],
)


class StartPRReviewRequest(BaseModel):
    owner: str = Field(
        ...,
        min_length=1,
        max_length=100,
        pattern=r"^[A-Za-z0-9_.-]+$",
        description="GitHub repository owner/organization",
    )
    repo: str = Field(
        ...,
        min_length=1,
        max_length=100,
        pattern=r"^[A-Za-z0-9_.-]+$",
        description="GitHub repository name",
    )
    pull_number: int = Field(..., ge=1, description="Pull request number")
    custom_diff: Optional[str] = Field(
        default=None,
        description="Optional custom diff override or simulated pull request content",
    )
    thread_id: Optional[str] = Field(
        default=None,
        description="Optional unique identifier for the LangGraph state thread",
    )


class ResumePRReviewRequest(BaseModel):
    decision: str = Field(
        ...,
        description="Human operator decision: 'approved', 'rejected', or 'revise'",
    )
    feedback: Optional[str] = Field(
        default="",
        description="Operator comments or revision instructions",
    )


class AgentPRReviewResponse(BaseModel):
    success: bool
    message: str
    thread_id: str
    status: str
    state: dict[str, Any]


@router.post("/review-pr", response_model=AgentPRReviewResponse)
async def start_pr_review(payload: StartPRReviewRequest):
    """
    Kicks off an autonomous agent PR review.
    Runs RAG retrieval, Gemini deep evaluation, and pauses at the human-in-the-loop gate.
    """
    try:
        thread_id = payload.thread_id or f"pr_{payload.owner}_{payload.repo}_{payload.pull_number}"
        state = await start_pr_review_run(
            owner=payload.owner,
            repo=payload.repo,
            pull_number=payload.pull_number,
            custom_diff=payload.custom_diff,
            thread_id=thread_id,
        )
        return AgentPRReviewResponse(
            success=True,
            message="PR review initiated and paused at human-in-the-loop checkpoint.",
            thread_id=thread_id,
            status=state.get("status", "pending_approval"),
            state=state,
        )
    except ValueError as err:
        raise HTTPException(status_code=422, detail=str(err))
    except Exception as err:
        logger.error("Failed to start PR review: %s", err, exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to initiate PR review.")


@router.get("/review-pr/{thread_id}/state", response_model=AgentPRReviewResponse)
async def get_pr_state(thread_id: str):
    """
    Retrieves the persisted state of a PR review thread from the LangGraph checkpointer.
    """
    try:
        state = await get_pr_review_state(thread_id)
        if not state:
            raise HTTPException(
                status_code=404,
                detail=f"No active or persisted review session found for thread_id: '{thread_id}'",
            )
        return AgentPRReviewResponse(
            success=True,
            message="Review state retrieved successfully.",
            thread_id=thread_id,
            status=state.get("status", "pending_approval"),
            state=state,
        )
    except HTTPException:
        raise
    except Exception as err:
        logger.error("Failed to retrieve PR state: %s", err, exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to retrieve PR review state.")


@router.post("/review-pr/{thread_id}/resume", response_model=AgentPRReviewResponse)
async def resume_pr_review(thread_id: str, payload: ResumePRReviewRequest):
    """
    Submits a human operator decision ('approved', 'rejected', 'revise')
    and resumes execution from the LangGraph checkpoint to post reviews or cycle back.
    """
    try:
        valid_decisions = ["approved", "rejected", "revise"]
        decision_clean = payload.decision.lower().strip()
        if decision_clean not in valid_decisions:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid decision '{payload.decision}'. Must be one of: {valid_decisions}",
            )

        updated_state = await resume_pr_review_run(
            thread_id=thread_id,
            decision=decision_clean,
            feedback=payload.feedback,
        )
        final_status = updated_state.get("status", "completed")
        if final_status == "pending_approval":
            msg = "Re-evaluation completed with reviewer feedback and paused for approval."
        elif final_status == "max_revisions_reached":
            msg = "Maximum revision cycles reached without final approval or rejection."
        else:
            msg = f"Review resumed with decision '{decision_clean}' and completed."

        return AgentPRReviewResponse(
            success=True,
            message=msg,
            thread_id=thread_id,
            status=final_status,
            state=updated_state,
        )
    except ThreadNotFoundError as err:
        raise HTTPException(status_code=404, detail=str(err))
    except ThreadNotPausedError as err:
        raise HTTPException(status_code=409, detail=str(err))
    except HTTPException:
        raise
    except Exception as err:
        logger.error("Failed to resume PR review: %s", err, exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to resume PR review.")
