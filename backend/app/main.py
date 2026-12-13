import asyncio
import contextlib
import logging

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from sqlalchemy import text

from .config import get_settings
from .db import engine, init_db
from .routers import auth, billing, documents, sample
from .services.usage import purge_expired

log = logging.getLogger("textpure")  # never logs document text, titles or emails


async def _cleanup_loop():
    while True:
        try:
            removed = await asyncio.to_thread(purge_expired)
            if removed:
                log.info("retention cleanup removed content from %d documents", removed)
        except Exception:
            log.exception("retention cleanup failed")
        await asyncio.sleep(300)


@contextlib.asynccontextmanager
async def lifespan(_app: FastAPI):
    get_settings()
    init_db()
    task = asyncio.create_task(_cleanup_loop())
    yield
    task.cancel()


app = FastAPI(title="TextPure API", version="1.0", lifespan=lifespan,
              docs_url="/api/docs", openapi_url="/api/openapi.json", redoc_url=None)


@app.middleware("http")
async def guard_requests(request: Request, call_next):
    """Cross-site request forgery defence and an early body-size limit."""
    if request.method in ("POST", "PUT", "PATCH", "DELETE") and request.url.path != "/api/billing/webhook":
        # Other sites cannot add this header without a CORS preflight, and CORS is not enabled.
        if request.headers.get("x-requested-with") != "textpure":
            return JSONResponse({"detail": "Request blocked."}, status_code=403)
    length = request.headers.get("content-length", "")
    if length.isdigit() and int(length) > (get_settings().max_upload_mb + 1) * 1024 * 1024:
        return JSONResponse({"detail": "That upload is too large."}, status_code=413)
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "same-origin"
    return response


@app.get("/api/health")
def health():
    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))
    return {"status": "ok", "database": engine.dialect.name}


app.include_router(auth.router)
app.include_router(documents.router)
app.include_router(billing.router)
app.include_router(sample.router)
