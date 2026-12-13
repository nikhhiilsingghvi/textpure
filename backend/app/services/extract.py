"""Read text out of PDF, DOCX and TXT files. Nothing here rewrites content."""
import io
import zipfile

import pymupdf
from docx import Document as DocxDocument
from docx.oxml.ns import qn
from docx.table import Table
from docx.text.paragraph import Paragraph

MAX_UNZIPPED = 80 * 1024 * 1024
MIME = {
    "pdf": "application/pdf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "txt": "text/plain; charset=utf-8",
}


class ExtractionError(ValueError):
    pass


def detect_type(filename: str, data: bytes) -> str:
    """Check the file's real contents against its extension."""
    extension = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if extension == "pdf":
        if not data.startswith(b"%PDF-"):
            raise ExtractionError("This file is named .pdf but is not a PDF.")
    elif extension == "docx":
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as archive:
                if "word/document.xml" not in archive.namelist():
                    raise ExtractionError("This file is named .docx but is not a Word document.")
                if sum(item.file_size for item in archive.infolist()) > MAX_UNZIPPED:
                    raise ExtractionError("This document expands to too much data to process.")
        except zipfile.BadZipFile:
            raise ExtractionError("This file is named .docx but is not a Word document.") from None
    elif extension == "txt":
        has_utf16_mark = data.startswith((b"\xff\xfe", b"\xfe\xff"))
        if b"\x00" in data and not has_utf16_mark:
            raise ExtractionError("This file is named .txt but contains binary data.")
    else:
        raise ExtractionError("Upload a PDF, DOCX or TXT file.")
    return extension


def _pdf_text(data: bytes, max_pages: int) -> str:
    with pymupdf.open(stream=data, filetype="pdf") as document:
        if document.needs_pass:
            raise ExtractionError("This PDF is password protected. Remove the password and try again.")
        if document.page_count > max_pages:
            raise ExtractionError(f"PDFs are limited to {max_pages} pages.")
        blocks = []
        for page in document:
            for block in page.get_text("blocks", sort=True):
                if block[6] == 0 and block[4].strip():  # 0 marks a text block
                    blocks.append(block[4].rstrip("\n"))
    return "\n\n".join(blocks)


def _docx_text(data: bytes) -> str:
    document = DocxDocument(io.BytesIO(data))
    pieces = []
    for child in document.element.body.iterchildren():
        if child.tag == qn("w:p"):
            pieces.append(Paragraph(child, document._body).text)
        elif child.tag == qn("w:tbl"):
            for row in Table(child, document._body).rows:
                cells, seen = [], set()
                for cell in row.cells:  # merged cells repeat, so count each once
                    if cell._tc not in seen:
                        seen.add(cell._tc)
                        cells.append(cell.text)
                pieces.append("\t".join(cells))
    return "\n\n".join(piece for piece in pieces if piece.strip())


def _txt_text(data: bytes) -> str:
    encoding = "utf-16" if data.startswith((b"\xff\xfe", b"\xfe\xff")) else "utf-8-sig"
    try:
        return data.decode(encoding)
    except UnicodeDecodeError:
        raise ExtractionError("Save this text file with UTF-8 encoding and upload it again.") from None


def extract_text(kind: str, data: bytes, max_pages: int = 200) -> str:
    try:
        if kind == "pdf":
            # PostgreSQL cannot store NUL; some PDFs emit it for unmapped glyphs.
            return _pdf_text(data, max_pages).replace("\x00", "")
        if kind == "docx":
            return _docx_text(data)
        return _txt_text(data)
    except ExtractionError:
        raise
    except Exception as error:  # parsers raise many exception types on damaged input
        raise ExtractionError(f"Could not read this {kind.upper()} file. It may be damaged.") from error
