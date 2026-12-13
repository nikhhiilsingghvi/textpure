"""Text exports and the analysis report. Exports are built from a copy; originals are only read."""
import io
import re
from html import escape

import pymupdf
from docx import Document as DocxDocument

from ..models import Document

_XML_UNSAFE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f￾￿]")


def to_docx(text: str) -> bytes:
    document = DocxDocument()
    for block in text.replace("\r\n", "\n").split("\n\n"):
        document.add_paragraph(_XML_UNSAFE.sub("", block))
    output = io.BytesIO()
    document.save(output)
    return output.getvalue()


def _html_to_pdf(html: str) -> bytes:
    page = pymupdf.paper_rect("a4")
    area = page + (56, 56, -56, -56)
    output = io.BytesIO()
    writer = pymupdf.DocumentWriter(output)
    story = pymupdf.Story(html, user_css="body{font-family:sans-serif;font-size:10pt;line-height:1.45}"
                                         "h1{font-size:20pt}h2{font-size:13pt;margin-top:14pt}"
                                         ".mono{font-family:monospace;font-size:8pt}")
    more = 1
    while more:
        device = writer.begin_page(page)
        more, _ = story.place(area)
        story.draw(device)
        writer.end_page()
    writer.close()
    return output.getvalue()


def to_pdf(text: str) -> bytes:
    blocks = text.replace("\r\n", "\n").split("\n\n")
    return _html_to_pdf("".join(f"<p>{escape(b).replace(chr(10), '<br>')}</p>" for b in blocks))


def report_data(document: Document, integrity: dict) -> dict:
    return {
        "title": document.title,
        "analyzed_at": document.created_at.isoformat() + "Z",
        "words": document.word_count,
        "characters": document.char_count,
        "paragraphs": document.paragraph_count,
        "sentences": document.sentence_count,
        "integrity": integrity,
        "estimate": document.result["estimate"],
        "signals": document.result["signals"],
        "engine": document.result["engine"],
        "limitations": document.result["limitations"],
    }


def report_pdf(document: Document, integrity: dict) -> bytes:
    data = report_data(document, integrity)
    estimate = data["estimate"]
    headline = (f"{estimate['score']}% (range {estimate['low']} to {estimate['high']}%), "
                f"{estimate['confidence']} confidence") if estimate["score"] is not None else estimate["reason"]
    signals = "".join(f"<p><b>{escape(s['label'])}: {s['score']}/100</b> ({escape(s['value'])})<br>"
                      f"{escape(s['explanation'])}</p>" for s in data["signals"])
    checks = "".join(f"<li>{'Passed' if c['passed'] else 'FAILED'}: {escape(c['label'])}</li>"
                     for c in integrity["checks"])
    flagged = "".join(
        "<p><i>{}</i><br>{}</p>".format(
            escape(document.original_text[slice(*document.result["sentences"][f["sentence"]])]),
            escape("; ".join(f["reasons"])))
        for f in document.result["flags"][:40])
    total = len(document.result["flags"])
    if total > 40:
        flagged += f"<p>{total - 40} more flagged passages are not listed here.</p>"
    status = "Original content preserved" if integrity["status"] == "preserved" else "Integrity check FAILED"
    return _html_to_pdf(
        f"<h1>TextPure analysis report</h1><p><b>{escape(data['title'])}</b><br>{data['analyzed_at']}<br>"
        f"{data['words']} words, {data['paragraphs']} paragraphs, {data['sentences']} sentences</p>"
        f"<h2>Estimated AI-likelihood (experimental)</h2><p>{escape(headline)}</p>"
        f"<h2>Content integrity</h2><p>{status}</p><ul>{checks}</ul>"
        f"<p class='mono'>Text SHA-256: {integrity['text_sha256']}</p>"
        f"<h2>Writing patterns</h2>{signals}"
        f"<h2>Flagged passages</h2>{flagged or '<p>None.</p>'}"
        "<h2>Limitations</h2><ul>" + "".join(f"<li>{escape(x)}</li>" for x in data["limitations"]) + "</ul>")
