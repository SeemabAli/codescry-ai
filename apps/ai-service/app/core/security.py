import hmac
from fastapi import Header, HTTPException, status

from app.core.config import settings


def verify_internal_api_key(
    x_internal_api_key: str | None = Header(default=None, alias="X-Internal-API-Key"),
) -> None:
    """
    Validates the shared internal API key for service-to-service requests.
    - If AI_SERVICE_API_KEY is configured, every protected request must match it.
    - In production, a missing AI_SERVICE_API_KEY fails closed (503).
    - In development with no key configured, requests are allowed for local testing.
    """
    expected = settings.AI_SERVICE_API_KEY.strip()
    if not expected:
        if settings.ENVIRONMENT.lower() == "production":
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Service authentication is not configured.",
            )
        return

    if not x_internal_api_key or not hmac.compare_digest(x_internal_api_key, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unauthorized internal API request.",
        )
