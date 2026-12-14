import re
from dataclasses import dataclass
from io import BytesIO
from pathlib import Path
from pypdf import PdfReader
from pypdf.errors import PdfReadError
from app.core.config import settings

ALLOWED_EXTENSIONS = {".pdf", ".txt", ".md"}
ALLOWED_MIME_TYPES = {
    ".pdf": {"application/pdf", "application/x-pdf", "application/octet-stream"},
    ".txt": {"text/plain", "application/octet-stream"},
    ".md": {"text/markdown", "text/x-markdown", "text/plain", "application/octet-stream"},
}


class DocumentExtractionError(Exception):
    """Raised when user-supplied text or uploaded document cannot be safely extracted."""


@dataclass
class ExtractedDocument:
    text: str
    source_name: str
    mime_type: str
    size_bytes: int
    page_count: int | None
    char_count: int
    chunks: list[str]
    truncated: bool = False


def normalize_text(raw: str) -> str:
    cleaned = raw.replace("\r\n", "\n").replace("\r", "\n")
    cleaned = re.sub(r"[ \t]+", " ", cleaned)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


def validate_meaningful_text(text: str) -> None:
    if len(text) < 40 or len(re.findall(r"\w+", text)) < 8:
        raise DocumentExtractionError(
            "Source material is too short or contains no meaningful extractable text (minimum 40 characters / 8 words)"
        )


def chunk_text(text: str, chunk_size: int | None = None, overlap: int | None = None) -> list[str]:
    size = chunk_size or settings.ai_chunk_size_chars
    ov = overlap if overlap is not None else settings.ai_chunk_overlap_chars
    if len(text) <= size:
        return [text]

    chunks: list[str] = []
    start = 0
    length = len(text)
    while start < length:
        end = min(start + size, length)
        if end < length:
            split_at = text.rfind("\n\n", start + size // 2, end)
            if split_at == -1:
                split_at = text.rfind(". ", start + size // 2, end)
            if split_at != -1 and split_at > start:
                end = split_at + 1
        chunk = text[start:end].strip()
        if chunk:
            chunks.append(chunk)
        if end >= length:
            break
        start = max(end - ov, start + 1)
    return chunks


def extract_from_text(raw_text: str, source_name: str = "Pasted text") -> ExtractedDocument:
    normalized = normalize_text(raw_text or "")
    validate_meaningful_text(normalized)
    truncated = False
    if len(normalized) > settings.ai_max_extracted_text_chars:
        normalized = normalized[: settings.ai_max_extracted_text_chars].rstrip()
        truncated = True
    return ExtractedDocument(
        text=normalized,
        source_name=source_name,
        mime_type="text/plain",
        size_bytes=len(raw_text.encode("utf-8", errors="ignore")),
        page_count=None,
        char_count=len(normalized),
        chunks=chunk_text(normalized),
        truncated=truncated,
    )


def _extract_pdf_bytes(raw_bytes: bytes) -> tuple[str, int]:
    if not raw_bytes.startswith(b"%PDF-"):
        raise DocumentExtractionError("Invalid PDF file signature")
    try:
        reader = PdfReader(BytesIO(raw_bytes), strict=False)
    except (PdfReadError, Exception):
        raise DocumentExtractionError("Could not read PDF file; it may be corrupted")

    if reader.is_encrypted:
        raise DocumentExtractionError("Encrypted or password-protected PDF files are not supported")

    pages_text: list[str] = []
    try:
        page_count = len(reader.pages)
        for idx, page in enumerate(reader.pages, start=1):
            extracted = (page.extract_text() or "").strip()
            if extracted:
                pages_text.append(f"[Page {idx}]\n{extracted}")
    except (PdfReadError, Exception):
        raise DocumentExtractionError("Failed to extract text from PDF; file may be corrupted")

    if not pages_text:
        raise DocumentExtractionError("PDF contains no extractable text (scanned images are not supported without OCR)")
    return "\n\n".join(pages_text), page_count


def _extract_plain_bytes(raw_bytes: bytes) -> str:
    if b"\x00" in raw_bytes[:4096]:
        raise DocumentExtractionError("Binary content is not allowed in text/markdown uploads")
    try:
        return raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        try:
            return raw_bytes.decode("latin-1")
        except UnicodeDecodeError:
            raise DocumentExtractionError("Could not decode uploaded text file")


def extract_from_upload(filename: str | None, content_type: str | None, raw_bytes: bytes) -> ExtractedDocument:
    if not filename:
        raise DocumentExtractionError("Uploaded file must have a filename")
    safe_name = Path(filename).name
    ext = Path(safe_name).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise DocumentExtractionError("Unsupported file type; allowed formats are .pdf, .txt, and .md")

    if content_type:
        base_mime = content_type.split(";")[0].strip().lower()
        if base_mime and base_mime not in ALLOWED_MIME_TYPES[ext]:
            raise DocumentExtractionError(f"Unexpected MIME type '{base_mime}' for {ext} file")

    if not raw_bytes:
        raise DocumentExtractionError("Uploaded file is empty")
    if len(raw_bytes) > settings.ai_max_file_size_bytes:
        max_mb = round(settings.ai_max_file_size_bytes / (1024 * 1024), 2)
        raise DocumentExtractionError(f"Uploaded file exceeds maximum allowed size of {max_mb} MB")

    page_count: int | None = None
    if ext == ".pdf":
        raw_text, page_count = _extract_pdf_bytes(raw_bytes)
        mime = "application/pdf"
    else:
        raw_text = _extract_plain_bytes(raw_bytes)
        mime = "text/markdown" if ext == ".md" else "text/plain"

    normalized = normalize_text(raw_text)
    validate_meaningful_text(normalized)
    truncated = False
    if len(normalized) > settings.ai_max_extracted_text_chars:
        normalized = normalized[: settings.ai_max_extracted_text_chars].rstrip()
        truncated = True

    return ExtractedDocument(
        text=normalized,
        source_name=safe_name,
        mime_type=mime,
        size_bytes=len(raw_bytes),
        page_count=page_count,
        char_count=len(normalized),
        chunks=chunk_text(normalized),
        truncated=truncated,
    )
