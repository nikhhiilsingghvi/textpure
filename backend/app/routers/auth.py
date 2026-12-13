from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError

from ..config import get_settings
from ..db import Session, get_db
from ..models import Document, User, utcnow
from ..security import (GUEST_COOKIE, SESSION_COOKIE, client_ip, current_user, hash_password,
                        limiter, optional_user, set_session, verify_password)
from ..services import usage
from .billing import cancel_subscription

router = APIRouter(prefix="/api")


class Signup(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    email: EmailStr
    password: str = Field(min_length=10, max_length=128)


class Login(BaseModel):
    email: EmailStr
    password: str = Field(max_length=128)


class Profile(BaseModel):
    name: str = Field(min_length=1, max_length=80)


class PasswordChange(BaseModel):
    current_password: str = Field(max_length=128)
    new_password: str = Field(min_length=10, max_length=128)


class DeleteAccount(BaseModel):
    password: str = Field(max_length=128)


def public_user(user: User) -> dict:
    return {"id": user.id, "name": user.name, "email": user.email, "plan": user.plan,
            "usage": usage.summary(user), "created_at": user.created_at.isoformat() + "Z"}


def _limit(request: Request) -> None:
    limiter.check(f"auth:{client_ip(request)}", get_settings().rate_auth_per_minute)


def _claim_guest_documents(db: Session, request: Request, user: User) -> None:
    """Move documents analyzed before signing in into the account."""
    key = request.cookies.get(GUEST_COOKIE)
    if not key:
        return
    documents = db.scalars(select(Document).where(Document.guest_key == key, Document.owner_id.is_(None)))
    for document in documents:
        document.owner_id, document.guest_key = user.id, None
        document.expires_at = usage.expiry_for(user, utcnow())


@router.post("/auth/signup", status_code=201)
def signup(body: Signup, request: Request, response: Response, db: Session = Depends(get_db)):
    _limit(request)
    user = User(name=body.name.strip() or "You", email=body.email.lower(),
                password_hash=hash_password(body.password))
    db.add(user)
    try:
        db.flush()
    except IntegrityError:
        raise HTTPException(409, "An account with this email already exists.") from None
    _claim_guest_documents(db, request, user)
    db.commit()
    set_session(response, user)
    response.delete_cookie(GUEST_COOKIE)
    return public_user(user)


@router.post("/auth/login")
def login(body: Login, request: Request, response: Response, db: Session = Depends(get_db)):
    _limit(request)
    user = db.scalar(select(User).where(User.email == body.email.lower()))
    if not verify_password(body.password, user.password_hash if user else None):
        raise HTTPException(401, "Email or password is incorrect.")
    _claim_guest_documents(db, request, user)
    db.commit()
    set_session(response, user)
    response.delete_cookie(GUEST_COOKIE)
    return public_user(user)


@router.post("/auth/logout", status_code=204)
def logout(response: Response, user: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    if user:  # also invalidates any copy of the old token
        db.execute(update(User).where(User.id == user.id).values(token_version=User.token_version + 1))
        db.commit()
    response.delete_cookie(SESSION_COOKIE)


@router.get("/auth/me")
def me(user: User | None = Depends(optional_user)):
    return {"user": public_user(user) if user else None}


@router.patch("/account")
def update_profile(body: Profile, user: User = Depends(current_user), db: Session = Depends(get_db)):
    user.name = body.name.strip() or user.name
    db.commit()
    return public_user(user)


@router.post("/account/password")
def change_password(body: PasswordChange, request: Request, response: Response,
                    user: User = Depends(current_user), db: Session = Depends(get_db)):
    _limit(request)
    if not verify_password(body.current_password, user.password_hash):
        raise HTTPException(400, "Your current password is incorrect.")
    user.password_hash = hash_password(body.new_password)
    user.token_version += 1
    db.commit()
    set_session(response, user)
    return {"ok": True}


@router.delete("/account", status_code=204)
def delete_account(body: DeleteAccount, request: Request, response: Response,
                   user: User = Depends(current_user), db: Session = Depends(get_db)):
    _limit(request)
    if not verify_password(body.password, user.password_hash):
        raise HTTPException(400, "Your password is incorrect.")
    cancel_subscription(user)
    db.delete(user)  # documents go with it (ON DELETE CASCADE)
    db.commit()
    response.delete_cookie(SESSION_COOKIE)
