"""Request and response shapes (validated automatically by FastAPI)."""
import re
from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

USERNAME_RE = re.compile(r"^[a-z0-9_.]{3,30}$")

# A base64 JPEG from the webcam is ~50-150 KB; this caps a single image string at ~7 MB.
ImageStr = Field(..., min_length=100, max_length=7_000_000)


def _clean_username(value: str) -> str:
    value = value.strip().lower()
    if not USERNAME_RE.match(value):
        raise ValueError("Username must be 3-30 characters: letters, numbers, dot or underscore")
    return value


class RegisterRequest(BaseModel):
    username: str
    full_name: str = Field(..., min_length=2, max_length=100)
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=72)
    images: List[str] = Field(..., min_length=1, max_length=10)

    _u = field_validator("username")(_clean_username)

    @field_validator("full_name")
    @classmethod
    def _name(cls, v: str) -> str:
        v = " ".join(v.split())
        if len(v) < 2:
            raise ValueError("Full name is too short")
        return v

    @field_validator("email")
    @classmethod
    def _email(cls, v: str) -> str:
        return v.lower()


class FaceLoginRequest(BaseModel):
    username: str
    frames: List[str] = Field(..., min_length=1, max_length=20)

    _u = field_validator("username")(_clean_username)


class PasswordLoginRequest(BaseModel):
    username: str
    password: str = Field(..., min_length=1, max_length=72)

    _u = field_validator("username")(_clean_username)


class UpdateFaceRequest(BaseModel):
    password: str = Field(..., min_length=1, max_length=72)
    images: List[str] = Field(..., min_length=1, max_length=10)


class DeleteAccountRequest(BaseModel):
    password: str = Field(..., min_length=1, max_length=72)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    full_name: str
    email: str
    created_at: datetime
    last_login_at: Optional[datetime] = None
    face_samples: int = 0


class MatchInfo(BaseModel):
    distance: float
    confidence: float  # 0-100, for display only


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserOut
    match: Optional[MatchInfo] = None


class AttemptOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    method: str
    success: bool
    reason: Optional[str]
    distance: Optional[float]
    ip_address: Optional[str]
    created_at: datetime


class PublicConfig(BaseModel):
    registration_photos: int
    liveness_check: bool
    max_failed_attempts: int
    lockout_minutes: int
