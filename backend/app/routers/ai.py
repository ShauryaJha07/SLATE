"""SLATE AI assistant endpoints powered by Google Gemini API."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.config import get_settings
from app.core.deps import get_current_user, require_group_membership, require_scope
from app.core.rate_limit import rate_limiter
from app.database import get_db
from app.models.entities import User
from app.schemas.api import AiAssistantRequest
from app.services.ai_service import AiServiceError, ask_slate_ai

router = APIRouter(prefix="/api/ai", tags=["SLATE AI"])


@router.get("/status", dependencies=[Depends(require_scope("read"))])
def ai_status():
    """Report whether backend Gemini AI integration is configured (never exposes secrets)."""
    settings = get_settings()
    configured = bool(settings.resolved_gemini_api_key())
    return {
        "configured": configured,
        "provider": "Google Gemini API",
        "model": settings.gemini_model,
        "message": (
            "SLATE AI is configured and ready."
            if configured
            else "GEMINI_API_KEY is not yet configured in the backend environment."
        ),
    }


@router.post("/assistant", dependencies=[Depends(require_scope("ai"))])
def chat_assistant(
    payload: AiAssistantRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Answer user questions about their authorized groups and expenses using Gemini AI."""
    settings = get_settings()
    allowed, _remaining, retry_after = rate_limiter.check(
        f"ai:{user.id}", settings.ai_rate_limit_per_minute
    )
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="SLATE AI rate limit exceeded. Please wait a minute before asking again.",
            headers={"Retry-After": str(retry_after)},
        )

    if payload.group_id is not None:
        require_group_membership(db, payload.group_id, user.id)

    try:
        result = ask_slate_ai(
            db,
            user,
            payload.question,
            group_id=payload.group_id,
            history=[{"role": h.role, "content": h.content} for h in payload.history],
        )
        return result
    except AiServiceError as exc:
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "detail": str(exc),
                "verified_context_available": exc.context_summary is not None,
                "group_count": exc.context_summary.get("group_count", 0) if exc.context_summary else 0,
            },
        )
