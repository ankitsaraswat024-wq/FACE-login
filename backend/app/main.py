"""
Face Login API

Start with:   python -m uvicorn app.main:app --reload
API docs at:  http://localhost:8000/docs
"""
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import OperationalError

logging.basicConfig(level=logging.INFO, format="%(levelname)s:     %(message)s")
logger = logging.getLogger("face_login")

from . import config  # noqa: E402  (loads .env)
from .database import DatabaseUnavailable, database_is_up, init_db  # noqa: E402
from .face_engine import FaceError  # noqa: E402  (also loads the face models once)
from .routers import auth, users  # noqa: E402
from .schemas import PublicConfig  # noqa: E402


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        init_db()
    except DatabaseUnavailable as e:
        # Keep running: requests return a clear 503 and setup is retried automatically.
        logger.error("=" * 70)
        logger.error(str(e))
        logger.error("The API is running, but logins will fail until the database is reachable.")
        logger.error("=" * 70)
    logger.info("Face Login API ready (API docs at /docs)")
    yield


app = FastAPI(title="Face Login API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_origin_regex=config.CORS_ORIGIN_REGEX,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------- error handling
@app.exception_handler(FaceError)
async def face_error_handler(_: Request, exc: FaceError):
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.message})


@app.exception_handler(DatabaseUnavailable)
async def db_unavailable_handler(_: Request, exc: DatabaseUnavailable):
    return JSONResponse(status_code=503, content={"detail": str(exc)})


@app.exception_handler(OperationalError)
async def db_error_handler(_: Request, exc: OperationalError):
    logger.error("Database error: %s", exc)
    return JSONResponse(status_code=503, content={"detail": "The database isn't responding. Try again in a moment."})


@app.exception_handler(RequestValidationError)
async def validation_handler(_: Request, exc: RequestValidationError):
    # Turn pydantic's list of errors into one readable sentence for the UI
    messages = []
    for err in exc.errors():
        field = err["loc"][-1] if err.get("loc") else "input"
        msg = str(err.get("msg", "is invalid")).removeprefix("Value error, ")
        label = str(field).replace("_", " ").capitalize()
        text = msg if field == "body" or msg.lower().startswith(label.lower()) else f"{label}: {msg}"
        messages.append(text if text.endswith((".", "!", "?")) else text + ".")
    return JSONResponse(status_code=422, content={"detail": " ".join(messages)})


@app.exception_handler(Exception)
async def unexpected_error_handler(_: Request, exc: Exception):
    logger.exception("Unexpected error")
    return JSONResponse(status_code=500, content={"detail": "Something went wrong on the server. Check the backend terminal."})


# ---------------------------------------------------------------- routes
app.include_router(auth.router)
app.include_router(users.router)


@app.get("/", include_in_schema=False)
def root():
    return {"message": "Face Login API is running. Open /docs for the API documentation."}


@app.get("/api/health", tags=["system"])
def health():
    db_ok = database_is_up()
    return JSONResponse(
        status_code=200 if db_ok else 503,
        content={"status": "ok" if db_ok else "degraded", "database": "up" if db_ok else "down"},
    )


@app.get("/api/config", response_model=PublicConfig, tags=["system"])
def public_config():
    """Settings the frontend needs (number of photos, blink check...)."""
    return PublicConfig(
        registration_photos=config.REGISTRATION_PHOTOS,
        liveness_check=config.LIVENESS_CHECK,
        max_failed_attempts=config.MAX_FAILED_ATTEMPTS,
        lockout_minutes=config.LOCKOUT_MINUTES,
    )
