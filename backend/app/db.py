from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from .config import get_settings


class Base(DeclarativeBase):
    pass


url = get_settings().database_url
engine = create_engine(
    url,
    pool_pre_ping=True,
    connect_args={"check_same_thread": False} if url.startswith("sqlite") else {},
)
SessionLocal = sessionmaker(engine, expire_on_commit=False)

if url.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def _enable_foreign_keys(connection, _record):
        connection.execute("PRAGMA foreign_keys=ON")


# Defence in depth on PostgreSQL: stored originals can be purged (set to NULL) but never edited.
_IMMUTABLE_TRIGGER = [
    """
    CREATE OR REPLACE FUNCTION protect_original_content() RETURNS trigger AS $$
    BEGIN
      IF (NEW.original_text IS NOT NULL AND NEW.original_text IS DISTINCT FROM OLD.original_text)
         OR (NEW.original_file IS NOT NULL AND NEW.original_file IS DISTINCT FROM OLD.original_file)
         OR NEW.text_sha256 IS DISTINCT FROM OLD.text_sha256
         OR NEW.file_sha256 IS DISTINCT FROM OLD.file_sha256 THEN
        RAISE EXCEPTION 'original content is immutable';
      END IF;
      RETURN NEW;
    END $$ LANGUAGE plpgsql
    """,
    "DROP TRIGGER IF EXISTS documents_immutable ON documents",
    """
    CREATE TRIGGER documents_immutable BEFORE UPDATE ON documents
    FOR EACH ROW EXECUTE FUNCTION protect_original_content()
    """,
]


def init_db() -> None:
    from . import models  # noqa: F401  (registers the tables)

    Base.metadata.create_all(engine)
    if engine.dialect.name == "postgresql":
        with engine.begin() as connection:
            for statement in _IMMUTABLE_TRIGGER:
                connection.execute(text(statement))


def get_db():
    with SessionLocal() as session:
        yield session


__all__ = ["Base", "Session", "SessionLocal", "engine", "get_db", "init_db"]
