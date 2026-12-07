import logging
from typing import Optional

import httpx
from google import genai
from google.genai import types

from app.core.config import settings

logger = logging.getLogger(__name__)

_genai_client: Optional[genai.Client] = None
_http_client: Optional[httpx.AsyncClient] = None


def init_genai_client() -> Optional[genai.Client]:
    """Initializes the shared Google GenAI client with explicit HTTP timeout."""
    global _genai_client
    if not settings.GEMINI_API_KEY:
        _genai_client = None
        return None

    timeout_ms = int(settings.GEMINI_TIMEOUT_SECONDS * 1000)
    _genai_client = genai.Client(
        api_key=settings.GEMINI_API_KEY,
        http_options=types.HttpOptions(timeout=timeout_ms),
    )
    logger.info(
        "Initialized shared Gemini client (model=%s, timeout_ms=%s).",
        settings.GEMINI_MODEL,
        timeout_ms,
    )
    return _genai_client


def get_genai_client() -> Optional[genai.Client]:
    """Returns the shared Gemini client, initializing lazily if needed."""
    global _genai_client
    if _genai_client is None and settings.GEMINI_API_KEY:
        return init_genai_client()
    return _genai_client


def close_genai_client() -> None:
    """Releases the shared Gemini client on shutdown."""
    global _genai_client
    if _genai_client is not None:
        close_fn = getattr(_genai_client, "close", None)
        if callable(close_fn):
            try:
                close_fn()
            except Exception as err:
                logger.warning("Error closing Gemini client: %s", err)
        _genai_client = None


def init_http_client() -> httpx.AsyncClient:
    """Initializes the shared httpx.AsyncClient for outbound HTTP calls (GitHub API)."""
    global _http_client
    if _http_client is not None and not _http_client.is_closed:
        return _http_client

    timeout = httpx.Timeout(
        timeout=settings.GITHUB_TIMEOUT_SECONDS,
        connect=min(5.0, settings.GITHUB_TIMEOUT_SECONDS),
    )
    _http_client = httpx.AsyncClient(
        timeout=timeout,
        follow_redirects=True,
        limits=httpx.Limits(max_connections=50, max_keepalive_connections=20),
    )
    logger.info(
        "Initialized shared httpx.AsyncClient (timeout=%ss).",
        settings.GITHUB_TIMEOUT_SECONDS,
    )
    return _http_client


def get_http_client() -> httpx.AsyncClient:
    """Returns the shared httpx.AsyncClient, initializing lazily if needed."""
    if _http_client is None or _http_client.is_closed:
        return init_http_client()
    return _http_client


async def close_http_client() -> None:
    """Closes the shared httpx.AsyncClient cleanly on shutdown."""
    global _http_client
    if _http_client is not None:
        if not _http_client.is_closed:
            await _http_client.aclose()
        _http_client = None
        logger.info("Closed shared httpx.AsyncClient.")
