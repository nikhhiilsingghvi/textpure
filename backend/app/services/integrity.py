"""Proves the stored content is still exactly what was received."""
import hashlib

from ..models import Document
from . import segment
from .extract import ExtractionError, extract_text


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def text_sha256(text: str) -> str:
    return sha256(text.encode("utf-8"))


def verify(document: Document, max_pages: int = 200) -> dict:
    text = document.original_text
    checks: list[dict] = []

    def add(check_id: str, label: str, passed: bool) -> None:
        checks.append({"id": check_id, "label": label, "passed": bool(passed)})

    if text is None:
        return {"status": "unavailable", "checks": [], "text_sha256": document.text_sha256,
                "file_sha256": document.file_sha256}

    add("text_hash", "Text matches its SHA-256 fingerprint", text_sha256(text) == document.text_sha256)
    if document.original_file is not None:
        data = bytes(document.original_file)
        add("file_hash", "File matches its SHA-256 fingerprint", sha256(data) == document.file_sha256)
        try:
            again = extract_text(document.source_type, data, max_pages)
        except ExtractionError:
            again = None
        add("re_extraction", "Reading the file again gives identical text", again == text)
    add("counts", "Word and character counts are unchanged",
        segment.word_count(text) == document.word_count and len(text) == document.char_count)
    paragraph_spans, sentence_spans = segment.paragraphs(text), segment.sentences(text)
    add("paragraphs", "Every paragraph is preserved",
        len(paragraph_spans) == document.paragraph_count and segment.covers_all(text, paragraph_spans))
    add("sentences", "Every sentence is preserved",
        len(sentence_spans) == document.sentence_count and segment.covers_all(text, sentence_spans))

    return {
        "status": "preserved" if all(c["passed"] for c in checks) else "failed",
        "checks": checks,
        "text_sha256": document.text_sha256,
        "file_sha256": document.file_sha256,
    }
