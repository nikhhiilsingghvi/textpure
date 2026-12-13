"""Split text into paragraphs and sentences as character offsets, leaving the text untouched."""
import re

Span = tuple[int, int]

_PARAGRAPH_BREAK = re.compile(r"\n[^\S\n]*\n\s*")
_SENTENCE_END = re.compile(r"[.!?…]+[\"'”’)\]]*(?=\s)|[。！？]+|\n+")
_ABBREVIATION = re.compile(r"(?:\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs|etc|Fig|Eq|No|Vol|al)|\b(?:e\.g|i\.e)|\b[A-Z])\.$")


def _trim(text: str, start: int, end: int) -> Span | None:
    while start < end and text[start].isspace():
        start += 1
    while end > start and text[end - 1].isspace():
        end -= 1
    return (start, end) if end > start else None


def paragraphs(text: str) -> list[Span]:
    spans, start = [], 0
    for match in _PARAGRAPH_BREAK.finditer(text):
        spans.append(_trim(text, start, match.start()))
        start = match.end()
    spans.append(_trim(text, start, len(text)))
    return [span for span in spans if span]


def sentences(text: str) -> list[Span]:
    spans = []
    for first, last in paragraphs(text):
        start = first
        for match in _SENTENCE_END.finditer(text, first, last):
            if match.group().startswith(".") and _ABBREVIATION.search(text[max(start, match.end() - 8):match.end()]):
                continue
            span = _trim(text, start, match.end())
            if span:
                spans.append(span)
            start = match.end()
        span = _trim(text, start, last)
        if span:
            spans.append(span)
    return spans


def covers_all(text: str, spans: list[Span]) -> bool:
    """True when the spans are ordered, do not overlap, and only whitespace lies between them."""
    cursor = 0
    for start, end in spans:
        if start < cursor or end <= start or text[cursor:start].strip():
            return False
        cursor = end
    return not text[cursor:].strip()


def word_count(text: str) -> int:
    return len(text.split())
