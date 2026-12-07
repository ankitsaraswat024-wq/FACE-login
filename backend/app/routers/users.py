"""Routes for the logged-in user: profile, activity, update face, delete account."""
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from .. import config
from ..database import get_db
from ..face_engine import enroll
from ..models import FaceEmbedding, LoginAttempt, User
from ..schemas import AttemptOut, DeleteAccountRequest, UpdateFaceRequest, UserOut
from ..security import get_current_user, verify_password
from ..services import find_face_owner, record_attempt, store_faces, user_out

router = APIRouter(prefix="/api/users", tags=["users"])


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return user_out(db, user)


@router.get("/me/activity", response_model=List[AttemptOut])
def my_activity(
    limit: int = Query(20, ge=1, le=100),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return db.scalars(
        select(LoginAttempt)
        .where(LoginAttempt.user_id == user.id)
        .order_by(LoginAttempt.created_at.desc())
        .limit(limit)
    ).all()


@router.put("/me/face", response_model=UserOut)
def update_face(
    body: UpdateFaceRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(body.password, user.password_hash):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Wrong password.")

    encodings = enroll(body.images, config.REGISTRATION_PHOTOS)
    if find_face_owner(db, encodings, exclude_user_id=user.id):
        raise HTTPException(status.HTTP_409_CONFLICT, "This face is already registered to another account.")

    db.execute(delete(FaceEmbedding).where(FaceEmbedding.user_id == user.id))
    store_faces(db, user, encodings)
    db.commit()
    record_attempt(db, username=user.username, method="face update", success=True, request=request, user=user)
    return user_out(db, user)


@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(body: DeleteAccountRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not verify_password(body.password, user.password_hash):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Wrong password.")
    db.delete(user)  # face data and history are deleted with it
    db.commit()
