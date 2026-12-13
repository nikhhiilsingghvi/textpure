import json
import secrets
import time
from pathlib import PurePosixPath
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, HTTPException, Request, Response, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import defer

from ..config import get_settings
from ..db import Session, SessionLocal, get_db
from ..models import Document, User, utcnow
from ..security import GUEST_COOKIE, client_ip, current_user, limiter, optional_user
from ..services import export, segment, usage
from ..services.analysis import ANALYZERS
from ..services.extract import MIME, ExtractionError, detect_type, extract_text
from ..services.integrity import sha256, text_sha256, verify

router = APIRouter(prefix="/api")


class TextSubmission(BaseModel):
    # JSON rather than a form field: browsers rewrite line endings inside form data.
    text: str = Field(min_length=1)
    title: str = Field(default="", max_length=200)


def _clean_title(name: str) -> str:
    name = PurePosixPath(name.replace("\\", "/")).name
    return "".join(c for c in name if c.isprintable()).strip()[:200]


def _disposition(filename: str) -> str:
    ascii_name = filename.encode("ascii", "ignore").decode().replace('"', "").replace("\\", "") or "download"
    return f"attachment; filename=\"{ascii_name}\"; filename*=UTF-8''{quote(filename)}"


def _download(data: bytes, mime: str, filename: str) -> Response:
    return Response(data, media_type=mime, headers={"Content-Disposition": _disposition(filename),
                                                    "Cache-Control": "no-store"})


def summary(document: Document) -> dict:
    return {
        "id": document.id, "title": document.title, "source_type": document.source_type,
        "words": document.word_count, "characters": document.char_count,
        "paragraphs": document.paragraph_count, "sentences": document.sentence_count,
        "ai_likelihood": document.ai_likelihood, "file_size": document.file_size,
        "created_at": document.created_at.isoformat() + "Z",
        "expires_at": document.expires_at.isoformat() + "Z",
        "content_deleted": document.purged_at is not None,
    }


def detail(document: Document) -> dict:
    return {**summary(document), "text": document.original_text, "analysis": document.result,
            "integrity": verify(document, get_settings().max_pages)}


def _analyze(request: Request, db: Session, user: User | None, *, title: str,
             text: str | None = None, data: bytes | None = None) -> StreamingResponse:
    """Run the pipeline and stream one JSON line as each real step starts."""
    settings = get_settings()
    limiter.check(f"analyze:{client_ip(request)}", settings.rate_analyze_per_minute)
    if data is not None:
        try:
            kind = detect_type(title, data)
        except ExtractionError as error:
            raise HTTPException(415, str(error)) from None
    else:
        kind = "text"
    if user and not usage.consume(db, user):
        raise HTTPException(402, "You have used every analysis in your plan this month.")
    guest_key = None if user else (request.cookies.get(GUEST_COOKIE) or secrets.token_urlsafe(24))
    user_id = user.id if user else None

    def events():
        succeeded = False
        started = time.perf_counter()

        def line(stage: str, label: str, **extra) -> str:
            ms = round((time.perf_counter() - started) * 1000)
            return json.dumps({"stage": stage, "label": label, "elapsed_ms": ms, **extra}) + "\n"

        with SessionLocal() as session:
            try:
                content = text
                if data is not None:
                    yield line("extract", f"Extracting text from your {kind.upper()} file")
                    content = extract_text(kind, data, settings.max_pages)
                if not content or not content.strip():
                    raise ExtractionError("No readable text found. Scanned pages need OCR first.")
                if len(content) > settings.max_chars:
                    raise ExtractionError(f"Documents are limited to {settings.max_chars:,} characters.")
                if "\x00" in content:
                    raise ExtractionError("The text contains a null character. Remove it and try again.")
                try:
                    content.encode("utf-8")
                except UnicodeEncodeError:
                    raise ExtractionError("The text contains a broken character. Paste it again.") from None

                yield line("fingerprint", "Fingerprinting the original with SHA-256")
                owner = session.get(User, user_id) if user_id else None
                now = utcnow()
                document = Document(
                    owner_id=user_id, guest_key=guest_key, title=title, source_type=kind,
                    original_text=content, text_sha256=text_sha256(content),
                    original_file=data, file_sha256=sha256(data) if data is not None else None,
                    file_size=len(data) if data is not None else len(content.encode("utf-8")),
                    word_count=segment.word_count(content), char_count=len(content),
                    paragraph_count=len(segment.paragraphs(content)),
                    sentence_count=len(segment.sentences(content)),
                    created_at=now, expires_at=usage.expiry_for(owner, now))

                steps = ANALYZERS["heuristic"].stages(content)
                while True:
                    try:
                        stage, label = next(steps)
                    except StopIteration as finished:
                        document.result = finished.value
                        break
                    yield line(stage, label)
                document.ai_likelihood = document.result["estimate"]["score"]
                session.add(document)
                session.commit()

                yield line("verify", "Verifying the stored copy against the original")
                session.refresh(document)
                body = detail(document)
                succeeded = True
                yield line("done", "Report ready", document=body)
            except ExtractionError as error:
                yield line("error", str(error))
            except Exception:
                session.rollback()
                yield line("error", "The analysis failed on the server. Please try again.")
                raise
            finally:
                if not succeeded and user_id:
                    owner = session.get(User, user_id)
                    if owner:
                        usage.refund(session, owner)

    response = StreamingResponse(events(), media_type="application/x-ndjson",
                                 headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})
    if guest_key:
        response.set_cookie(GUEST_COOKIE, guest_key, max_age=settings.guest_retention_hours * 3600,
                            httponly=True, samesite="lax", secure=settings.cookie_secure)
    return response


@router.post("/documents/text")
def analyze_text(body: TextSubmission, request: Request, db: Session = Depends(get_db),
                 user: User | None = Depends(optional_user)):
    if len(body.text) > get_settings().max_chars:
        raise HTTPException(413, f"Text is limited to {get_settings().max_chars:,} characters.")
    title = _clean_title(body.title) or " ".join(body.text.split()[:7])[:80] or "Pasted text"
    return _analyze(request, db, user, title=title, text=body.text)


@router.post("/documents/file")
def analyze_file(request: Request, file: UploadFile = File(...), db: Session = Depends(get_db),
                 user: User | None = Depends(optional_user)):
    limit = get_settings().max_upload_mb
    data = file.file.read(limit * 1024 * 1024 + 1)
    if len(data) > limit * 1024 * 1024:
        raise HTTPException(413, f"Files are limited to {limit} MB.")
    if not data:
        raise HTTPException(400, "That file is empty.")
    return _analyze(request, db, user, title=_clean_title(file.filename or "") or "document", data=data)


def owned_document(document_id: str, request: Request, db: Session = Depends(get_db),
                   user: User | None = Depends(optional_user)) -> Document:
    """404 for both missing and someone else's, so IDs cannot be probed."""
    document = db.get(Document, document_id)
    guest_key = request.cookies.get(GUEST_COOKIE)
    allowed = document is not None and (
        (user is not None and document.owner_id == user.id)
        or (document.owner_id is None and guest_key and secrets.compare_digest(document.guest_key or "", guest_key)))
    if not allowed:
        raise HTTPException(404, "Document not found.")
    if document.purged_at is None and document.expires_at <= utcnow():
        document.purge()
        db.commit()
    return document


def readable(document: Document = Depends(owned_document)) -> Document:
    if document.original_text is None:
        raise HTTPException(410, "This document's content was deleted when its retention period ended.")
    return document


def _verified(document: Document) -> dict:
    integrity = verify(document, get_settings().max_pages)
    if integrity["status"] != "preserved":
        raise HTTPException(409, "Integrity check failed, so the export was blocked.")
    return integrity


@router.get("/documents")
def history(q: str = "", offset: int = 0, limit: int = 20,
            user: User = Depends(current_user), db: Session = Depends(get_db)):
    query = select(Document).where(Document.owner_id == user.id)
    if q.strip():
        query = query.where(Document.title.icontains(q.strip(), autoescape=True))
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    rows = db.scalars(query.options(defer(Document.original_file), defer(Document.original_text),
                                    defer(Document.result))
                      .order_by(Document.created_at.desc())
                      .offset(max(0, offset)).limit(min(max(1, limit), 100)))
    return {"total": total, "items": [summary(d) for d in rows]}


@router.get("/stats")
def stats(user: User = Depends(current_user), db: Session = Depends(get_db)):
    count, words, average = db.execute(
        select(func.count(), func.coalesce(func.sum(Document.word_count), 0), func.avg(Document.ai_likelihood))
        .where(Document.owner_id == user.id)).one()
    return {"documents": count, "words": int(words),
            "average_likelihood": None if average is None else round(float(average)),
            "usage": usage.summary(user)}


@router.get("/documents/{document_id}")
def get_document(document: Document = Depends(owned_document)):
    return detail(document) if document.original_text is not None else {**summary(document), "text": None}


@router.delete("/documents/{document_id}", status_code=204)
def delete_document(document: Document = Depends(owned_document), db: Session = Depends(get_db)):
    db.delete(document)
    db.commit()


@router.get("/documents/{document_id}/original")
def download_original(document: Document = Depends(readable)):
    _verified(document)
    if document.original_file is not None:
        return _download(bytes(document.original_file), MIME[document.source_type], document.title)
    return _download(document.original_text.encode("utf-8"), MIME["txt"], f"{document.title}.txt")


@router.get("/documents/{document_id}/export")
def export_text(format: str = "txt", document: Document = Depends(readable)):
    _verified(document)
    builders = {"txt": lambda t: t.encode("utf-8"), "docx": export.to_docx, "pdf": export.to_pdf}
    if format not in builders:
        raise HTTPException(400, "Choose txt, docx or pdf.")
    stem = document.title.rsplit(".", 1)[0] if document.source_type != "text" else document.title
    return _download(builders[format](document.original_text), MIME[format], f"{stem} (text).{format}")


@router.get("/documents/{document_id}/report")
def report(format: str = "pdf", document: Document = Depends(readable)):
    integrity = verify(document, get_settings().max_pages)
    if format == "json":
        body = json.dumps(export.report_data(document, integrity), indent=2, ensure_ascii=False)
        return _download(body.encode("utf-8"), "application/json", "textpure-report.json")
    if format != "pdf":
        raise HTTPException(400, "Choose pdf or json.")
    return _download(export.report_pdf(document, integrity), MIME["pdf"], "textpure-report.pdf")
