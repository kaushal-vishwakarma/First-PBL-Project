from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.core.config import get_settings

_settings = get_settings()
_BACKEND_DIR = Path(__file__).resolve().parents[2]


def _resolve_url(url: str) -> str:
    # Make relative SQLite paths absolute so every process uses the SAME file
    # (fixes the duplicate weathercast.sqlite3 created when running from another folder).
    prefix = "sqlite:///./"
    if url.startswith(prefix):
        return "sqlite:///" + (_BACKEND_DIR / url[len(prefix):]).as_posix()
    return url


_url = _resolve_url(_settings.database_url)
_connect_args = {"check_same_thread": False} if _url.startswith("sqlite") else {}

engine = create_engine(_url, pool_pre_ping=True, connect_args=_connect_args)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)


class Base(DeclarativeBase):
    """All ORM models inherit from this (added in Step 5)."""


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
