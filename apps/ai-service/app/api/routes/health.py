from datetime import datetime, timezone
from fastapi import APIRouter, Response

from app.agents.agent_graph import check_checkpointer_health
from app.core.config import settings
from app.services.rag_service import rag_service

router = APIRouter()


@router.get("/health")
async def health_check(response: Response):
    has_gemini = bool(settings.GEMINI_API_KEY)
    has_openai = bool(settings.OPENAI_API_KEY)

    active_provider = "local"
    if settings.AI_ANALYZER_MODE == "llm":
        if settings.AI_PROVIDER == "openai" and has_openai:
            active_provider = f"openai ({settings.OPENAI_MODEL})"
        elif has_gemini:
            active_provider = f"gemini ({settings.GEMINI_MODEL})"
        elif has_openai:
            active_provider = f"openai ({settings.OPENAI_MODEL})"
        else:
            active_provider = "missing_api_key"

    qdrant_ok, qdrant_detail = rag_service.check_health()
    checkpointer_ok, checkpointer_detail = await check_checkpointer_health()

    all_healthy = qdrant_ok and checkpointer_ok
    if not all_healthy:
        response.status_code = 503

    return {
        "success": all_healthy,
        "status": "healthy" if all_healthy else "degraded",
        "message": (
            f"{settings.AI_SERVICE_NAME} is running"
            if all_healthy
            else f"{settings.AI_SERVICE_NAME} is degraded"
        ),
        "environment": settings.ENVIRONMENT,
        "analyzerMode": settings.AI_ANALYZER_MODE,
        "aiProvider": active_provider,
        "geminiConfigured": has_gemini,
        "geminiModel": settings.GEMINI_MODEL,
        "dependencies": {
            "qdrant": {"ok": qdrant_ok, "detail": qdrant_detail},
            "checkpointer": {"ok": checkpointer_ok, "detail": checkpointer_detail},
        },
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
