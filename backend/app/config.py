"""Application settings. Every value can be changed in backend/.env."""
import os
import secrets
import logging
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent  # the backend/ folder
load_dotenv(BASE_DIR / ".env")

logger = logging.getLogger("face_login")


def _bool(name: str, default: bool) -> bool:
    return os.getenv(name, str(default)).strip().lower() in {"1", "true", "yes", "on"}


def _float(name: str, default: float) -> float:
    try:
        return float(os.getenv(name, default))
    except ValueError:
        return default


def _int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, default))
    except ValueError:
        return default


# ---------- Database ----------
def _normalise_db_url(url: str) -> str:
    """Hosting providers (Neon, Render, Supabase...) give postgres:// or postgresql:// URLs.
    SQLAlchemy needs the driver name, so add it."""
    url = url.strip()
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg2://" + url[len(prefix):]
    return url


DATABASE_URL = _normalise_db_url(
    os.getenv("DATABASE_URL", "postgresql+psycopg2://postgres:12345@localhost:5432/face_login")
)

# ---------- Security ----------
JWT_SECRET = os.getenv("JWT_SECRET") or ""
if len(JWT_SECRET) < 32:
    # A random secret still works, but every restart logs everyone out.
    JWT_SECRET = secrets.token_urlsafe(48)
    logger.warning("JWT_SECRET missing or too short in .env - using a temporary random secret.")
JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_MINUTES = _int("ACCESS_TOKEN_MINUTES", 60)

# Lock an account after this many failed logins within LOCKOUT_MINUTES
MAX_FAILED_ATTEMPTS = _int("MAX_FAILED_ATTEMPTS", 5)
LOCKOUT_MINUTES = _int("LOCKOUT_MINUTES", 15)

# ---------- Face recognition ----------
# Lower = stricter. 0.6 is the library default; 0.5 is a good balance for logins.
FACE_MATCH_TOLERANCE = _float("FACE_MATCH_TOLERANCE", 0.5)
# Two accounts can't share a face closer than this
DUPLICATE_FACE_TOLERANCE = _float("DUPLICATE_FACE_TOLERANCE", 0.42)
# Photos taken at registration
REGISTRATION_PHOTOS = _int("REGISTRATION_PHOTOS", 3)
# Require the user to blink during face login (stops printed photos)
LIVENESS_CHECK = _bool("LIVENESS_CHECK", False)
# Largest accepted image (after base64 decoding)
MAX_IMAGE_BYTES = _int("MAX_IMAGE_MB", 5) * 1024 * 1024

# ---------- CORS ----------
# Exact frontend addresses, comma-separated (no trailing slash), e.g. https://facelogin.vercel.app
CORS_ORIGINS = [
    o.strip().rstrip("/")
    for o in os.getenv("CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")
    if o.strip()
]
# Optional pattern, e.g. ^https://facelogin(-[a-z0-9-]+)?\.vercel\.app$ to also allow Vercel preview URLs
CORS_ORIGIN_REGEX = os.getenv("CORS_ORIGIN_REGEX", "").strip() or None
