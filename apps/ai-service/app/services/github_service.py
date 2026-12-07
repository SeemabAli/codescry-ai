import logging
import re
from typing import Any, Optional
import httpx
from pydantic import BaseModel, Field

from app.core.config import settings
from app.core.resources import get_http_client

logger = logging.getLogger(__name__)

_GITHUB_IDENTIFIER_RE = re.compile(r"^[A-Za-z0-9_.-]+$")


def _validate_github_identifier(value: str, label: str) -> str:
    cleaned = (value or "").strip()
    if not _GITHUB_IDENTIFIER_RE.match(cleaned) or cleaned in {".", ".."}:
        raise ValueError(f"Invalid GitHub {label}: must match ^[A-Za-z0-9_.-]+$")
    return cleaned


class GitHubPRMetadata(BaseModel):
    owner: str
    repo: str
    pull_number: int
    title: str
    description: str
    author: str
    diff_url: str
    html_url: str
    base_branch: str
    head_branch: str
    diff_content: str
    changed_files_count: int = 1


class GitHubReviewComment(BaseModel):
    path: Optional[str] = None
    line: Optional[int] = None
    body: str


class GitHubReviewResult(BaseModel):
    action: str  # "approved", "changes_requested", "commented"
    comment_count: int
    summary_posted: str
    pr_url: str
    is_live_call: bool
    status_message: str


async def fetch_pull_request(
    owner: str,
    repo: str,
    pull_number: int,
    custom_diff: Optional[str] = None,
) -> GitHubPRMetadata:
    """
    Fetches PR metadata and unified diff via GitHub REST API.
    If custom_diff is provided (e.g. from user input or tests), it is used directly.
    """
    owner = _validate_github_identifier(owner, "owner")
    repo = _validate_github_identifier(repo, "repo")
    headers = {
        "Accept": "application/vnd.github.v3+json",
        "User-Agent": "CodeScry-AI-Agent",
    }
    if settings.GITHUB_TOKEN:
        headers["Authorization"] = f"token {settings.GITHUB_TOKEN}"

    api_base = f"https://api.github.com/repos/{owner}/{repo}/pulls/{pull_number}"

    # If custom diff was provided, use it
    if custom_diff and custom_diff.strip():
        return GitHubPRMetadata(
            owner=owner,
            repo=repo,
            pull_number=pull_number,
            title=f"Pull Request #{pull_number} ({repo})",
            description="Locally provided pull request diff for CodeScry review.",
            author="contributor",
            diff_url=f"https://github.com/{owner}/{repo}/pull/{pull_number}.diff",
            html_url=f"https://github.com/{owner}/{repo}/pull/{pull_number}",
            base_branch="main",
            head_branch="feature/update",
            diff_content=custom_diff,
            changed_files_count=1,
        )

    last_error = f"Failed to fetch PR {owner}/{repo}#{pull_number} from GitHub."
    try:
        client = get_http_client()
        meta_resp = await client.get(
            api_base,
            headers=headers,
            timeout=settings.GITHUB_TIMEOUT_SECONDS,
        )
        if meta_resp.status_code == 200:
            meta_json = meta_resp.json()
            # Fetch unified diff
            diff_headers = dict(headers)
            diff_headers["Accept"] = "application/vnd.github.v3.diff"
            diff_resp = await client.get(
                api_base,
                headers=diff_headers,
                timeout=settings.GITHUB_TIMEOUT_SECONDS,
            )
            diff_text = diff_resp.text if diff_resp.status_code == 200 else ""

            return GitHubPRMetadata(
                owner=owner,
                repo=repo,
                pull_number=pull_number,
                title=meta_json.get("title", f"PR #{pull_number}"),
                description=meta_json.get("body", "") or "",
                author=meta_json.get("user", {}).get("login", "unknown"),
                diff_url=meta_json.get("diff_url", ""),
                html_url=meta_json.get("html_url", ""),
                base_branch=meta_json.get("base", {}).get("ref", "main"),
                head_branch=meta_json.get("head", {}).get("ref", "feature"),
                diff_content=diff_text,
                changed_files_count=meta_json.get("changed_files", 1),
            )
        else:
            logger.warning(
                "GitHub API returned %s for PR #%s (%s/%s).",
                meta_resp.status_code,
                pull_number,
                owner,
                repo,
            )
            last_error = f"GitHub API returned status {meta_resp.status_code} for {owner}/{repo}#{pull_number}."
    except httpx.TimeoutException as err:
        logger.warning("GitHub API timed out fetching PR %s/%s#%s: %s", owner, repo, pull_number, err)
        last_error = f"GitHub API timed out while fetching PR {owner}/{repo}#{pull_number}."
    except Exception as err:
        logger.warning("Failed to fetch live PR from GitHub: %s", err)
        last_error = f"Failed to fetch PR {owner}/{repo}#{pull_number} from GitHub."

    allow_fallback = (
        settings.ENVIRONMENT.lower() != "production"
        and settings.ALLOW_MOCK_FALLBACK
    )
    if not allow_fallback:
        raise RuntimeError(
            f"{last_error} Provide a custom_diff or verify GITHUB_TOKEN and repository access."
        )

    # Development-only mock PR when ALLOW_MOCK_FALLBACK=true
    sample_diff = """diff --git a/src/controllers/auth.controller.ts b/src/controllers/auth.controller.ts
index e69de29..b1b2b3b 100644
--- a/src/controllers/auth.controller.ts
+++ b/src/controllers/auth.controller.ts
@@ -10,6 +10,14 @@ export async function login(req, res) {
+  const { username, password } = req.body;
+  // TODO: Add password hashing
+  const user = await User.findOne({ username, password: password });
+  if (user) {
+    return res.json({ token: "static-jwt-token", user });
+  }
+  return res.status(401).send("Invalid credentials");
 }
"""
    return GitHubPRMetadata(
        owner=owner,
        repo=repo,
        pull_number=pull_number,
        title=f"Update authentication controller (PR #{pull_number})",
        description="Implements initial login endpoint without hashing or input sanitization.",
        author="developer",
        diff_url=f"https://github.com/{owner}/{repo}/pull/{pull_number}.diff",
        html_url=f"https://github.com/{owner}/{repo}/pull/{pull_number}",
        base_branch="main",
        head_branch="feature/auth-endpoints",
        diff_content=sample_diff,
        changed_files_count=1,
    )


async def post_github_review(
    owner: str,
    repo: str,
    pull_number: int,
    event: str,  # "APPROVE", "REQUEST_CHANGES", "COMMENT"
    body: str,
    comments: Optional[list[dict[str, Any]]] = None,
) -> GitHubReviewResult:
    """
    Submits an autonomous review or approval to GitHub.
    Uses GITHUB_TOKEN if available, otherwise records the action in sandbox mode.
    """
    owner = _validate_github_identifier(owner, "owner")
    repo = _validate_github_identifier(repo, "repo")
    pr_url = f"https://github.com/{owner}/{repo}/pull/{pull_number}"
    comments_list = comments or []

    if settings.GITHUB_TOKEN:
        headers = {
            "Accept": "application/vnd.github.v3+json",
            "Authorization": f"token {settings.GITHUB_TOKEN}",
            "User-Agent": "CodeScry-AI-Agent",
        }
        api_url = f"https://api.github.com/repos/{owner}/{repo}/pulls/{pull_number}/reviews"

        payload = {
            "event": event,
            "body": body,
            "comments": comments_list,
        }

        try:
            client = get_http_client()
            res = await client.post(
                api_url,
                headers=headers,
                json=payload,
                timeout=settings.GITHUB_TIMEOUT_SECONDS,
            )
            if res.status_code in [200, 201]:
                logger.info("Successfully posted live GitHub review to %s with event %s", pr_url, event)
                return GitHubReviewResult(
                    action=event.lower(),
                    comment_count=len(comments_list),
                    summary_posted=body,
                    pr_url=pr_url,
                    is_live_call=True,
                    status_message=f"Live review posted to GitHub PR #{pull_number} ({event})",
                )
            else:
                logger.warning(
                    "GitHub review submission failed (%s): %s. Falling back to recorded output.",
                    res.status_code,
                    res.text,
                )
        except httpx.TimeoutException as ex:
            logger.error("GitHub review submission timed out for %s: %s", pr_url, ex)
        except Exception as ex:
            logger.error("Error posting review to GitHub: %s", ex)

    # Sandbox / simulated mode
    action_desc = "Approved" if event == "APPROVE" else "Requested Changes" if event == "REQUEST_CHANGES" else "Commented"
    return GitHubReviewResult(
        action=event.lower(),
        comment_count=len(comments_list),
        summary_posted=body,
        pr_url=pr_url,
        is_live_call=False,
        status_message=f"Autonomous review completed in agent sandbox ({action_desc}). Ready to sync to GitHub when GITHUB_TOKEN is active.",
    )
