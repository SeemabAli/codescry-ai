from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.agents.agent_graph import close_agent_graph, init_agent_graph
from app.api.routes import agent_router, health_router, review_router
from app.core.config import settings
from app.core.resources import (
    close_genai_client,
    close_http_client,
    init_genai_client,
    init_http_client,
)
from app.services.rag_service import rag_service

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    logger.info("Starting %s (env=%s)...", settings.AI_SERVICE_NAME, settings.ENVIRONMENT)
    init_genai_client()
    init_http_client()
    rag_service.initialize()
    await init_agent_graph()
    try:
        yield
    finally:
        logger.info("Shutting down %s...", settings.AI_SERVICE_NAME)
        await close_agent_graph()
        rag_service.close()
        await close_http_client()
        close_genai_client()


def _resolve_cors_origins() -> list[str]:
    env_origins = [
        origin.strip()
        for origin in settings.CORS_ORIGINS.split(",")
        if origin.strip()
    ]
    if settings.ENVIRONMENT.lower() == "production":
        return env_origins or [settings.NODE_API_URL]

    dev_defaults = [
        "http://localhost:3000",
        "http://localhost:3001",
        "http://localhost:3002",
        "http://localhost:5000",
        "http://127.0.0.1:3000",
        "http://127.0.0.1:3001",
        "http://127.0.0.1:3002",
        "http://127.0.0.1:5000",
    ]
    return list(dict.fromkeys([*env_origins, settings.NODE_API_URL, *dev_defaults]))


app = FastAPI(
    title=settings.AI_SERVICE_NAME,
    version="2.0.0",
    description="FastAPI Agentic AI service for CodeScry AI autonomous PR code review workflows.",
    lifespan=lifespan,
)

cors_kwargs = {
    "allow_origins": _resolve_cors_origins(),
    "allow_credentials": True,
    "allow_methods": ["*"],
    "allow_headers": ["*"],
}
if settings.ENVIRONMENT.lower() != "production":
    cors_kwargs["allow_origin_regex"] = r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$"

app.add_middleware(CORSMiddleware, **cors_kwargs)

app.include_router(health_router)
app.include_router(review_router)
app.include_router(agent_router)


@app.get("/")
def root():
    return {
        "success": True,
        "message": "Welcome to CodeScry AI Autonomous PR Review Service",
        "version": "2.0.0",
        "endpoints": {
            "structured_review": "/api/review-code",
            "agent_start": "/api/agent/review-pr",
            "agent_state": "/api/agent/review-pr/{thread_id}/state",
            "agent_resume": "/api/agent/review-pr/{thread_id}/resume",
            "health": "/health",
            "docs": "/docs",
        },
    }
