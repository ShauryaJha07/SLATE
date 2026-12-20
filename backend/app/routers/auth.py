"""Authentication endpoints: register, login, logout, password change."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.deps import require_jwt_user
from app.core.security import create_access_token, hash_password, verify_password
from app.database import get_db
from app.models.entities import Invitation, Notification, User, UserPreference
from app.schemas.api import (
    AuthResponse,
    ChangePasswordRequest,
    LoginRequest,
    RegisterRequest,
    UserOut,
    UserPreferencesOut,
)
from app.services.money import MoneyValidationError, normalize_currency

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


def serialize_user(user: User) -> UserOut:
    prefs = user.preferences
    prefs_out = UserPreferencesOut(
        timezone=prefs.timezone if prefs else "UTC",
        language=prefs.language if prefs else "en",
        theme=prefs.theme if prefs else "system",
        date_format=prefs.date_format if prefs else "medium",
        notify_invitations=prefs.notify_invitations if prefs else True,
        notify_expenses=prefs.notify_expenses if prefs else True,
        notify_settlements=prefs.notify_settlements if prefs else True,
    )
    return UserOut(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        country=user.country,
        preferred_currency=user.preferred_currency,
        avatar_url=user.avatar_url,
        is_active=user.is_active,
        created_at=user.created_at,
        preferences=prefs_out,
    )


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    """Register a new SLATE account and return an access JWT."""
    if payload.password != payload.confirm_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password and confirmation password do not match.",
        )

    try:
        currency = normalize_currency(payload.preferred_currency)
    except MoneyValidationError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    email_norm = payload.email.strip().lower()
    existing = db.query(User).filter(User.email == email_norm).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists.",
        )

    user = User(
        full_name=payload.full_name.strip(),
        email=email_norm,
        password_hash=hash_password(payload.password),
        country=payload.country.upper(),
        preferred_currency=currency,
        is_active=True,
        token_version=1,
    )
    db.add(user)
    db.flush()

    prefs = UserPreference(
        user_id=user.id,
        timezone=payload.timezone.strip() or "UTC",
        language="en",
        theme="system",
    )
    db.add(prefs)

    # Notify user if there are pending invitations addressed to their email
    pending_invites = (
        db.query(Invitation)
        .filter(Invitation.invited_email == email_norm, Invitation.status == "pending")
        .all()
    )
    for inv in pending_invites:
        db.add(
            Notification(
                user_id=user.id,
                group_id=inv.group_id,
                type="invitation",
                title="Pending group invitation",
                message="You have an invitation waiting to join a group on SLATE. Open Groups to accept or decline.",
                link="/groups",
                is_read=False,
            )
        )

    db.commit()
    db.refresh(user)

    token, expires_at = create_access_token(user.id, user.token_version)
    return AuthResponse(access_token=token, expires_at=expires_at, user=serialize_user(user))


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    """Authenticate with email and password and receive a JWT access token."""
    email_norm = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email_norm).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been deactivated.",
        )

    token, expires_at = create_access_token(user.id, user.token_version)
    return AuthResponse(access_token=token, expires_at=expires_at, user=serialize_user(user))


@router.post("/logout")
def logout(user: User = Depends(require_jwt_user), db: Session = Depends(get_db)):
    """Invalidate all currently issued JWT sessions for the authenticated user."""
    user.token_version = (user.token_version or 1) + 1
    db.commit()
    return {"message": "Signed out successfully. Active sessions invalidated."}


@router.post("/change-password", response_model=AuthResponse)
def change_password(
    payload: ChangePasswordRequest,
    user: User = Depends(require_jwt_user),
    db: Session = Depends(get_db),
):
    """Change the user's password and rotate session tokens."""
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )
    if payload.new_password != payload.confirm_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password and confirmation password do not match.",
        )
    if payload.new_password == payload.current_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be different from your current password.",
        )

    user.password_hash = hash_password(payload.new_password)
    user.token_version = (user.token_version or 1) + 1
    db.commit()
    db.refresh(user)

    token, expires_at = create_access_token(user.id, user.token_version)
    return AuthResponse(access_token=token, expires_at=expires_at, user=serialize_user(user))
