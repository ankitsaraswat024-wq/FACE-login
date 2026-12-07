"""Register, face login and password login."""
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import config
from ..database import get_db
from ..face_engine import enroll, match_frames
from ..models import FaceEmbedding, User
from ..schemas import AuthResponse, FaceLoginRequest, MatchInfo, PasswordLoginRequest, RegisterRequest
from ..security import hash_password, verify_password
from ..services import auth_response, ensure_not_locked, find_face_owner, record_attempt, store_faces

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(body: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    existing = db.scalars(select(User).where(or_(User.username == body.username, User.email == body.email))).first()
    if existing:
        field = "username" if existing.username == body.username else "email"
        raise HTTPException(status.HTTP_409_CONFLICT, f"That {field} is already registered.")

    encodings = enroll(body.images, config.REGISTRATION_PHOTOS)

    if find_face_owner(db, encodings):
        raise HTTPException(status.HTTP_409_CONFLICT, "This face is already registered to another account.")

    user = User(
        username=body.username,
        full_name=body.full_name,
        email=body.email,
        password_hash=hash_password(body.password),
    )
    db.add(user)
    try:
        db.flush()
        store_faces(db, user, encodings)
        db.commit()
    except IntegrityError:  # two people registering the same name at the same moment
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "That username or email is already registered.")

    record_attempt(db, username=user.username, method="register", success=True, request=request, user=user)
    return auth_response(db, user)


@router.post("/login/face", response_model=AuthResponse)
def login_with_face(body: FaceLoginRequest, request: Request, db: Session = Depends(get_db)):
    user = db.scalars(select(User).where(User.username == body.username)).first()
    if user is None or not user.is_active:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"No account found for '{body.username}'. Register first.")

    ensure_not_locked(db, user.username)

    known = db.scalars(select(FaceEmbedding.vector).where(FaceEmbedding.user_id == user.id)).all()
    if not known:
        raise HTTPException(status.HTTP_409_CONFLICT, "This account has no face registered. Log in with your password.")

    result = match_frames(known, body.frames, config.FACE_MATCH_TOLERANCE, config.LIVENESS_CHECK)

    if not result.matched:
        if result.blink_detected is False:
            reason, message = "no blink", "We didn't see you blink. Blink once while the camera scans."
        else:
            reason = "face mismatch"
            message = "Your face didn't match this account. Try again in good light, looking straight at the camera."
        record_attempt(db, username=user.username, method="face", success=False, request=request,
                       user=user, reason=reason, distance=result.distance)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, message)

    record_attempt(db, username=user.username, method="face", success=True, request=request,
                   user=user, distance=result.distance)
    return auth_response(db, user, MatchInfo(distance=result.distance, confidence=result.confidence))


@router.post("/login/password", response_model=AuthResponse)
def login_with_password(body: PasswordLoginRequest, request: Request, db: Session = Depends(get_db)):
    ensure_not_locked(db, body.username)

    user = db.scalars(select(User).where(User.username == body.username)).first()
    if user is None or not user.is_active or not verify_password(body.password, user.password_hash):
        record_attempt(db, username=body.username, method="password", success=False, request=request,
                       user=user, reason="wrong password" if user else "unknown username")
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Wrong username or password.")

    record_attempt(db, username=user.username, method="password", success=True, request=request, user=user)
    return auth_response(db, user)
