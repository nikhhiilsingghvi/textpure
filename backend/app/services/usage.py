"""Plan limits and retention."""
from datetime import datetime, timedelta

from sqlalchemy import case, delete, or_, select, update

from ..config import PLANS, get_settings
from ..db import Session, SessionLocal
from ..models import Document, User, utcnow


def plan_of(user: User) -> dict:
    return PLANS.get(user.plan, PLANS["free"])


def summary(user: User) -> dict:
    plan = plan_of(user)
    used = user.usage_count if user.usage_month == utcnow().strftime("%Y-%m") else 0
    return {"used": used, "limit": plan["monthly_analyses"], "plan_name": plan["name"],
            "retention_hours": plan["retention_hours"]}


def expiry_for(user: User | None, now: datetime) -> datetime:
    hours = plan_of(user)["retention_hours"] if user else get_settings().guest_retention_hours
    return now + timedelta(hours=hours)


def consume(db: Session, user: User) -> bool:
    """Count one analysis. A single UPDATE, so parallel requests cannot pass the limit."""
    month = utcnow().strftime("%Y-%m")
    limit = plan_of(user)["monthly_analyses"]
    result = db.execute(
        update(User)
        .where(User.id == user.id, or_(User.usage_month != month, User.usage_count < limit))
        .values(usage_month=month,
                usage_count=case((User.usage_month == month, User.usage_count + 1), else_=1))
        .execution_options(synchronize_session=False))
    db.commit()
    return result.rowcount == 1


def refund(db: Session, user: User) -> None:
    db.execute(update(User).where(User.id == user.id, User.usage_count > 0)
               .values(usage_count=User.usage_count - 1).execution_options(synchronize_session=False))
    db.commit()


def purge_expired() -> int:
    """Delete guest rows outright, and strip content from expired account documents."""
    with SessionLocal() as db:
        now = utcnow()
        removed = db.execute(delete(Document).where(Document.owner_id.is_(None), Document.expires_at <= now)).rowcount
        for document in db.scalars(select(Document).where(Document.expires_at <= now, Document.purged_at.is_(None))):
            document.purge()
            removed += 1
        db.commit()
        return removed
