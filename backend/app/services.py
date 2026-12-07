"""Shared helpers used by the routers: login history, account lockout, token responses."""
from datetime import datetime, timedelta, timezone
from typing import List, Optional

from fastapi import HTTPException, Request, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from . import config
from .face_engine import closest_distance
from .models import FaceEmbedding, LoginAttempt, User
from .schemas import AuthResponse, MatchInfo, UserOut
from .security import create_access_token


def client_ip(request: Request) -> Optional[str]:
    return request.client.host if request.client else None


def record_attempt(
    db: Session,
    *,
    username: str,
    method: str,
    success: bool,
    request: Request,
    user: Optional[User] = None,
    reason: Optional[str] = None,
    distance: Optional[float] = None,
) -> None:
    db.add(
        LoginAttempt(
            user_id=user.id if user else None,
            username=username,
            method=method,
            success=success,
            reason=(reason or "")[:200] or None,
            distance=distance,
            ip_address=client_ip(request),
        )
    )
    db.commit()


def ensure_not_locked(db: Session, username: str) -> None:
    """Blocks the login when there were too many failures since the last success."""
    now = datetime.now(timezone.utc)
    window_start = now - timedelta(minutes=config.LOCKOUT_MINUTES)

    last_success = db.scalar(
        select(func.max(LoginAttempt.created_at)).where(
            LoginAttempt.username == username, LoginAttempt.success.is_(True)
        )
    )
    since = max(window_start, last_success) if last_success else window_start

    failures = db.scalars(
        select(LoginAttempt.created_at)
        .where(
            LoginAttempt.username == username,
            LoginAttempt.success.is_(False),
            LoginAttempt.created_at > since,
        )
        .order_by(LoginAttempt.created_at.desc())
    ).all()

    if len(failures) >= config.MAX_FAILED_ATTEMPTS:
        unlock_at = failures[0] + timedelta(minutes=config.LOCKOUT_MINUTES)
        minutes = max(1, int((unlock_at - now).total_seconds() // 60) + 1)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many failed attempts. This account is locked for {minutes} more minute(s).",
        )


def find_face_owner(db: Session, encodings, exclude_user_id: Optional[int] = None) -> Optional[User]:
    """Returns another user whose stored face is (almost) identical, if any."""
    query = select(FaceEmbedding.user_id, FaceEmbedding.vector)
    if exclude_user_id is not None:
        query = query.where(FaceEmbedding.user_id != exclude_user_id)
    rows = db.execute(query).all()
    if not rows:
        return None

    by_user: dict = {}
    for user_id, vector in rows:
        by_user.setdefault(user_id, []).append(vector)

    for user_id, vectors in by_user.items():
        if any(closest_distance(vectors, enc) <= config.DUPLICATE_FACE_TOLERANCE for enc in encodings):
            return db.get(User, user_id)
    return None


def user_out(db: Session, user: User) -> UserOut:
    samples = db.scalar(select(func.count()).select_from(FaceEmbedding).where(FaceEmbedding.user_id == user.id)) or 0
    data = UserOut.model_validate(user)
    data.face_samples = samples
    return data


def auth_response(db: Session, user: User, match: Optional[MatchInfo] = None) -> AuthResponse:
    user.last_login_at = datetime.now(timezone.utc)
    db.commit()
    return AuthResponse(
        access_token=create_access_token(user),
        expires_in=config.ACCESS_TOKEN_MINUTES * 60,
        user=user_out(db, user),
        match=match,
    )


def store_faces(db: Session, user: User, encodings: List) -> None:
    for enc in encodings:
        db.add(FaceEmbedding(user_id=user.id, vector=[float(x) for x in enc]))
