"""User profile, preferences, and avatar endpoints."""
from __future__ import annotations

import secrets
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.config import UPLOADS_DIR, get_settings
from app.core.deps import get_current_user, require_jwt_user, require_scope
from app.database import get_db
from app.models.entities import User, UserPreference
from app.routers.auth import serialize_user
from app.schemas.api import UpdateProfileRequest, UserOut
from app.services.money import MoneyValidationError, normalize_currency

router = APIRouter(prefix="/api/users", tags=["Users"])

ALLOWED_AVATAR_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
}


@router.get("/me", response_model=UserOut, dependencies=[Depends(require_scope("read"))])
def get_me(user: User = Depends(get_current_user)):
    """Get the authenticated user's profile and preferences."""
    return serialize_user(user)


@router.put("/me", response_model=UserOut, dependencies=[Depends(require_scope("write"))])
def update_me(
    payload: UpdateProfileRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Update profile details and international preferences."""
    if payload.full_name is not None:
        cleaned = payload.full_name.strip()
        if len(cleaned) < 2:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Full name must be at least 2 characters.",
            )
        user.full_name = cleaned

    if payload.country is not None:
        user.country = payload.country.strip().upper()

    if payload.preferred_currency is not None:
        try:
            user.preferred_currency = normalize_currency(payload.preferred_currency)
        except MoneyValidationError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    if payload.preferences is not None:
        prefs = user.preferences
        if not prefs:
            prefs = UserPreference(user_id=user.id)
            db.add(prefs)
            db.flush()
        for field in (
            "timezone",
            "language",
            "theme",
            "date_format",
            "notify_invitations",
            "notify_expenses",
            "notify_settlements",
        ):
            val = getattr(payload.preferences, field)
            if val is not None:
                setattr(prefs, field, val)

    db.commit()
    db.refresh(user)
    return serialize_user(user)


@router.post("/me/avatar", response_model=UserOut)
async def upload_avatar(
    file: UploadFile = File(...),
    user: User = Depends(require_jwt_user),
    db: Session = Depends(get_db),
):
    """Upload a profile picture (PNG, JPG, WebP, or GIF, max 2 MB)."""
    settings = get_settings()
    content_type = (file.content_type or "").lower()
    if content_type not in ALLOWED_AVATAR_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported image format. Please upload PNG, JPEG, WebP, or GIF.",
        )

    data = await file.read()
    if len(data) == 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")
    if len(data) > settings.max_avatar_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Profile image exceeds maximum allowed size of 2 MB.",
        )

    # Delete previous uploaded avatar if local
    if user.avatar_url and user.avatar_url.startswith("/uploads/"):
        old_path = UPLOADS_DIR / Path(user.avatar_url).name
        if old_path.exists():
            old_path.unlink(missing_ok=True)

    filename = f"avatar_{user.id}_{secrets.token_hex(8)}{ALLOWED_AVATAR_TYPES[content_type]}"
    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    target = UPLOADS_DIR / filename
    target.write_bytes(data)

    user.avatar_url = f"/uploads/{filename}"
    db.commit()
    db.refresh(user)
    return serialize_user(user)


@router.delete("/me/avatar", response_model=UserOut)
def delete_avatar(user: User = Depends(require_jwt_user), db: Session = Depends(get_db)):
    """Remove the user's current profile picture."""
    if user.avatar_url and user.avatar_url.startswith("/uploads/"):
        old_path = UPLOADS_DIR / Path(user.avatar_url).name
        if old_path.exists():
            old_path.unlink(missing_ok=True)
    user.avatar_url = None
    db.commit()
    db.refresh(user)
    return serialize_user(user)
