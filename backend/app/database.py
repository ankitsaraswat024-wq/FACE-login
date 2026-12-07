"""PostgreSQL connection. Creates the database and tables automatically on first start."""
import logging

import psycopg2
from psycopg2 import sql
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from .config import DATABASE_URL

logger = logging.getLogger("face_login")


class Base(DeclarativeBase):
    pass


engine = create_engine(DATABASE_URL, pool_pre_ping=True, pool_size=5, max_overflow=10)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class DatabaseUnavailable(RuntimeError):
    """Raised with a plain-language message when PostgreSQL can't be reached."""


def _explain(error: Exception) -> str:
    msg = str(error)
    url = make_url(DATABASE_URL)
    if "Connection refused" in msg or "could not connect" in msg or "timeout" in msg.lower():
        if url.host in (None, "localhost", "127.0.0.1"):
            return (
                f"Can't reach PostgreSQL at {url.host or 'localhost'}:{url.port or 5432}. "
                "Make sure PostgreSQL is installed and its Windows service is running (services.msc)."
            )
        return f"Can't reach the database server at {url.host}. Check DATABASE_URL and that the database is running."
    if "password authentication failed" in msg:
        return f"PostgreSQL rejected the password for user '{url.username}'. Fix DATABASE_URL in backend/.env."
    return f"Database error: {msg.strip()}"


def _connect(dbname: str):
    url = make_url(DATABASE_URL)
    # Pass URL options such as ?sslmode=require (needed by Neon, Supabase, Render...)
    options = {k: (v[0] if isinstance(v, tuple) else v) for k, v in url.query.items()}
    return psycopg2.connect(
        host=url.host or "localhost",
        port=url.port or 5432,
        user=url.username,
        password=url.password,
        dbname=dbname,
        connect_timeout=10,
        **options,
    )


def ensure_database_exists() -> None:
    """Creates our database if it is missing.

    First tries the database itself (hosted providers create it for you and often
    don't allow connecting to the 'postgres' maintenance database). Only if it
    doesn't exist yet, connects to 'postgres' to create it (local installs)."""
    url = make_url(DATABASE_URL)
    try:
        _connect(url.database).close()
        return
    except psycopg2.OperationalError as e:
        if "does not exist" not in str(e):
            raise DatabaseUnavailable(_explain(e)) from None

    try:
        conn = _connect("postgres")
    except psycopg2.OperationalError as e:
        raise DatabaseUnavailable(_explain(e)) from None

    conn.autocommit = True
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT 1 FROM pg_database WHERE datname = %s", (url.database,))
            if cur.fetchone() is None:
                cur.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(url.database)))
                logger.info("Created database '%s'", url.database)
    finally:
        conn.close()


_ready = False


def init_db() -> None:
    """Creates the database and tables. Safe to call many times."""
    global _ready
    if _ready:
        return
    from . import models  # noqa: F401  (registers the tables)

    ensure_database_exists()
    try:
        Base.metadata.create_all(bind=engine)
    except Exception as e:
        raise DatabaseUnavailable(_explain(e)) from None
    _ready = True
    logger.info("Database ready")


def database_is_up() -> bool:
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return True
    except Exception:
        return False


def get_db():
    """FastAPI dependency: one session per request, always closed.
    If PostgreSQL wasn't running when the server started, this retries the setup."""
    if not _ready:
        init_db()  # raises DatabaseUnavailable -> turned into a 503 by main.py
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
