import json
import secrets
import time
from pathlib import PurePosixPath
from typing import Literal
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, Response, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import defer

from ..config import get_settings
from ..db import Session, SessionLocal, get_db
from ..models import Document, User, utcnow
from ..security import GUEST_COOKIE, client_ip, current_user, limiter, optional_user
from ..services import export, llm, segment, usage
from ..services.analysis import ANALYZERS
from ..services.extract import MIME, ExtractionError, detect_type, extract_text
from ..services.integrity import sha256, text_sha256, verify
from ..services.transform import TONES, transform

router = APIRouter(prefix="/api")

Mode = Literal["strict", "natural"]
Tone = Literal["preserve", "professional", "casual", "academic", "plain"]


class TextSubmission(BaseModel):
    # JSON rather than a form field: browsers rewrite line endings inside form data.
    text: str = Field(min_length=1)
    title: str = Field(default="", max_length=200)
    mode: Mode = "strict"
    tone: Tone = "preserve"
    model: str = Field(default="", max_length=100)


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
        "file_size": document.file_size,
        "created_at": document.created_at.isoformat() + "Z",
        "expires_at": document.expires_at.isoformat() + "Z",
        "content_deleted": document.purged_at is not None,
    }


def detail(document: Document) -> dict:
    return {**summary(document), "text": document.original_text, "analysis": document.result,
            "integrity": verify(document, get_settings().max_pages)}


def _pick_model(requested: str) -> str:
    served = llm.available_models()
    if not served:
        raise HTTPException(503, "No language model is available, so natural rewriting is off. "
                                 "Strict preservation still works.")
    if requested and requested not in served:
        raise HTTPException(400, "That model is not available.")
    return requested or served[0]


def _analyze(request: Request, db: Session, user: User | None, *, title: str, mode: str, tone: str,
             model: str, text: str | None = None, data: bytes | None = None) -> StreamingResponse:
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
    if mode == "natural":
        model = _pick_model(model)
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
                if mode == "natural" and len(content) > settings.llm_max_chars:
                    raise ExtractionError(f"Natural rewriting is limited to {settings.llm_max_chars:,} characters.")

                yield line("fingerprint", "Fingerprinting the original with SHA-256")
                now = utcnow()
                document = Document(
                    owner_id=user_id, guest_key=guest_key, title=title, source_type=kind,
                    original_text=content, text_sha256=text_sha256(content),
                    original_file=data, file_sha256=sha256(data) if data is not None else None,
                    file_size=len(data) if data is not None else len(content.encode("utf-8")),
                    word_count=segment.word_count(content), char_count=len(content),
                    paragraph_count=len(segment.paragraphs(content)),
                    sentence_count=len(segment.sentences(content)),
                    created_at=now)

                steps = ANALYZERS["heuristic"].stages(content)
                while True:
                    try:
                        stage, label = next(steps)
                    except StopIteration as finished:
                        analysis = finished.value
                        break
                    yield line(stage, label)

                changes = {"mode": mode}
                if mode == "natural":
                    steps = transform(content, tone, model, settings.llm_review)
                    while True:
                        try:
                            stage, label = next(steps)
                        except StopIteration as finished:
                            changes.update(finished.value, tone=tone, model=model, local=llm.is_local())
                            break
                        yield line(stage, label)
                document.result = {**analysis, "transform": changes}
                # Looked up only now, so no database connection is held while the model works.
                owner = session.get(User, user_id) if user_id else None
                document.expires_at = usage.expiry_for(owner, now)
                session.add(document)
                session.commit()

                yield line("verify", "Verifying the stored copy against the original")
                session.refresh(document)
                body = detail(document)
                succeeded = True
                yield line("done", "Report ready", document=body)
            except (ExtractionError, llm.LLMError) as error:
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
    return _analyze(request, db, user, title=title, text=body.text, mode=body.mode, tone=body.tone, model=body.model)


@router.post("/documents/file")
def analyze_file(request: Request, file: UploadFile = File(...), mode: Mode = Form("strict"),
                 tone: Tone = Form("preserve"), model: str = Form("", max_length=100),
                 db: Session = Depends(get_db), user: User | None = Depends(optional_user)):
    title, data = _read_upload(file)
    return _analyze(request, db, user, title=title, data=data, mode=mode, tone=tone, model=model)


def _read_upload(file: UploadFile) -> tuple[str, bytes]:
    limit = get_settings().max_upload_mb
    data = file.file.read(limit * 1024 * 1024 + 1)
    if len(data) > limit * 1024 * 1024:
        raise HTTPException(413, f"Files are limited to {limit} MB.")
    if not data:
        raise HTTPException(400, "That file is empty.")
    return _clean_title(file.filename or "") or "document", data


@router.post("/extract")
def extract_preview(request: Request, file: UploadFile = File(...)):
    """The text a file contains, for preview. Nothing is stored."""
    settings = get_settings()
    limiter.check(f"extract:{client_ip(request)}", settings.rate_analyze_per_minute * 3)
    title, data = _read_upload(file)
    try:
        text = extract_text(detect_type(title, data), data, settings.max_pages)
    except ExtractionError as error:
        raise HTTPException(415, str(error)) from None
    return {"text": text[:settings.max_chars], "words": segment.word_count(text), "characters": len(text)}


@router.get("/transform/options")
def transform_options():
    models = llm.available_models()
    return {"available": bool(models), "models": models, "local": llm.is_local(),
            "max_chars": get_settings().llm_max_chars,
            "tones": [{"id": key, "label": label} for key, (label, _) in TONES.items()]}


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
    count, words = db.execute(
        select(func.count(), func.coalesce(func.sum(Document.word_count), 0))
        .where(Document.owner_id == user.id)).one()
    return {"documents": count, "words": int(words), "usage": usage.summary(user)}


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
def export_text(format: str = "txt", version: Literal["original", "output"] = "original",
                document: Document = Depends(readable)):
    _verified(document)
    text, label, changed = document.original_text, "text", {}
    if version == "output":
        changes = (document.result or {}).get("transform") or {}
        if changes.get("mode") != "natural":
            raise HTTPException(400, "This document was not rewritten.")
        text, label = changes["output"], "natural"
        changed = export.replacements(changes["blocks"])
    builders = {"txt": lambda t: t.encode("utf-8"), "docx": export.to_docx, "pdf": export.to_pdf}
    if format not in builders:
        raise HTTPException(400, "Choose txt, docx or pdf.")
    stem = document.title.rsplit(".", 1)[0] if document.source_type != "text" else document.title
    content = None
    if format == "docx" and version == "output" and document.source_type == "docx":
        content = export.rewrite_docx(bytes(document.original_file), changed)
    return _download(content or builders[format](text), MIME[format], f"{stem} ({label}).{format}")


@router.get("/documents/{document_id}/report")
def report(format: str = "pdf", document: Document = Depends(readable)):
    integrity = verify(document, get_settings().max_pages)
    if format == "json":
        body = json.dumps(export.report_data(document, integrity), indent=2, ensure_ascii=False)
        return _download(body.encode("utf-8"), "application/json", "textpure-report.json")
    if format != "pdf":
        raise HTTPException(400, "Choose pdf or json.")
    return _download(export.report_pdf(document, integrity), MIME["pdf"], "textpure-report.pdf")
