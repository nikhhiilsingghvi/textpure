import secrets
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from threading import Lock

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import Argon2Error, InvalidHashError
from fastapi import Depends, HTTPException, Request, Response

from .config import get_settings
from .db import Session, get_db
from .models import User

SESSION_COOKIE = "tp_session"
GUEST_COOKIE = "tp_guest"
_hasher = PasswordHasher()
_DUMMY_HASH = _hasher.hash("timing-equaliser-password")


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, stored: str | None) -> bool:
    # Hash even for unknown emails, so response time does not reveal which accounts exist.
    try:
        _hasher.verify(stored or _DUMMY_HASH, password)
    except (Argon2Error, InvalidHashError):
        return False
    return stored is not None


def set_session(response: Response, user: User) -> None:
    settings = get_settings()
    expires = datetime.now(timezone.utc) + timedelta(days=settings.session_days)
    token = jwt.encode({"sub": user.id, "ver": user.token_version, "exp": expires},
                       settings.secret_key, algorithm="HS256")
    response.set_cookie(SESSION_COOKIE, token, max_age=settings.session_days * 86400,
                        httponly=True, samesite="lax", secure=settings.cookie_secure, path="/")


def optional_user(request: Request, db: Session = Depends(get_db)) -> User | None:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        return None
    try:
        claims = jwt.decode(token, get_settings().secret_key, algorithms=["HS256"])
    except jwt.PyJWTError:
        return None
    user = db.get(User, claims.get("sub"))
    if not user or user.token_version != claims.get("ver"):
        return None
    return user


def current_user(user: User | None = Depends(optional_user)) -> User:
    if not user:
        raise HTTPException(401, "Sign in to continue.")
    return user


def client_ip(request: Request) -> str:
    settings = get_settings()
    # Compared as bytes: compare_digest rejects non-ASCII strings.
    if settings.proxy_secret and secrets.compare_digest(
            request.headers.get("x-proxy-secret", "").encode(), settings.proxy_secret.encode()):
        if ip := request.headers.get("x-client-ip"):
            return ip
    if settings.trust_proxy and request.headers.get("x-real-ip"):
        return request.headers["x-real-ip"]
    return request.client.host if request.client else "unknown"


class RateLimiter:
    """Sliding-window limiter held in memory. Use Redis if you run several API processes."""

    def __init__(self):
        self.hits: dict[str, deque] = defaultdict(deque)
        self.lock = Lock()

    def check(self, key: str, limit: int, window: int = 60) -> None:
        now = time.monotonic()
        with self.lock:
            if len(self.hits) > 10_000:  # drop idle keys so memory stays bounded
                for stale in [k for k, q in self.hits.items() if not q or q[-1] < now - 3600]:
                    del self.hits[stale]
            queue = self.hits[key]
            while queue and queue[0] <= now - window:
                queue.popleft()
            if len(queue) >= limit:
                retry = int(window - (now - queue[0])) + 1
                raise HTTPException(429, f"Too many requests. Try again in {retry} seconds.",
                                    headers={"Retry-After": str(retry)})
            queue.append(now)


limiter = RateLimiter()
