import uuid
from datetime import datetime, timezone

from sqlalchemy import JSON, DateTime, ForeignKey, LargeBinary, String, Text, event, inspect
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base


def utcnow() -> datetime:
    """Naive UTC, so SQLite and PostgreSQL compare timestamps the same way."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def new_id() -> str:
    return str(uuid.uuid4())


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(80))
    password_hash: Mapped[str] = mapped_column(String(255))
    plan: Mapped[str] = mapped_column(String(16), default="free")
    token_version: Mapped[int] = mapped_column(default=0)
    usage_month: Mapped[str] = mapped_column(String(7), default="")
    usage_count: Mapped[int] = mapped_column(default=0)
    stripe_customer_id: Mapped[str | None] = mapped_column(String(64), index=True)
    stripe_subscription_id: Mapped[str | None] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Document(Base):
    __tablename__ = "documents"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    owner_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    guest_key: Mapped[str | None] = mapped_column(String(64), index=True)
    title: Mapped[str] = mapped_column(String(200))
    source_type: Mapped[str] = mapped_column(String(8))  # text, pdf, docx, txt
    original_file: Mapped[bytes | None] = mapped_column(LargeBinary)
    original_text: Mapped[str | None] = mapped_column(Text)
    file_sha256: Mapped[str | None] = mapped_column(String(64))
    text_sha256: Mapped[str] = mapped_column(String(64))
    file_size: Mapped[int] = mapped_column(default=0)
    word_count: Mapped[int]
    char_count: Mapped[int]
    paragraph_count: Mapped[int]
    sentence_count: Mapped[int]
    result: Mapped[dict | None] = mapped_column(JSON)
    ai_likelihood: Mapped[int | None]
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime, index=True)
    purged_at: Mapped[datetime | None] = mapped_column(DateTime)

    def purge(self) -> None:
        """Delete the content but keep the summary row for the owner's history."""
        self.original_file = None
        self.original_text = None
        self.result = None
        self.purged_at = utcnow()


@event.listens_for(Document, "before_update")
def _refuse_content_edits(_mapper, _connection, target: Document) -> None:
    state = inspect(target)
    for name in ("original_text", "original_file", "text_sha256", "file_sha256"):
        history = state.attrs[name].history
        if history.has_changes() and getattr(target, name) is not None:
            raise ValueError(f"{name} is immutable")
