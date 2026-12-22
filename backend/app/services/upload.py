"""Secure bulk document upload, magic-byte validation, ZIP bomb protection, and SHA-256 deduplication."""

import hashlib
import os
import re
import uuid
import zipfile
from pathlib import Path, PurePosixPath
from typing import List, Tuple

from fastapi import HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import Document


SUPPORTED_EXTENSIONS = {".pdf", ".jpg", ".jpeg", ".png", ".tiff", ".tif", ".webp", ".docx", ".txt"}


def sanitize_filename(filename: str) -> str:
    """Strip directory components and unsafe characters from a filename."""
    base = os.path.basename(filename or "document")
    cleaned = re.sub(r"[^a-zA-Z0-9._-]+", "_", base).strip("._")
    return cleaned[:200] or "document"


def detect_file_type_by_magic(header: bytes, ext: str) -> Tuple[bool, str]:
    """Validate actual file signature rather than trusting file extension alone."""
    if ext == ".pdf":
        if header.startswith(b"%PDF"):
            return True, "application/pdf"
        return False, ""
    if ext in {".jpg", ".jpeg"}:
        if header.startswith(b"\xff\xd8\xff"):
            return True, "image/jpeg"
        return False, ""
    if ext == ".png":
        if header.startswith(b"\x89PNG\r\n\x1a\n"):
            return True, "image/png"
        return False, ""
    if ext in {".tif", ".tiff"}:
        if header.startswith(b"II*\x00") or header.startswith(b"MM\x00*"):
            return True, "image/tiff"
        return False, ""
    if ext == ".webp":
        if header[:4] == b"RIFF" and header[8:12] == b"WEBP":
            return True, "image/webp"
        return False, ""
    if ext == ".docx":
        if header.startswith(b"PK\x03\x04"):
            return True, "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        return False, ""
    if ext == ".txt":
        # Reject obvious binary headers
        if b"\x00" in header[:512]:
            return False, ""
        return True, "text/plain"
    return False, ""


def _store_bytes_streamed(
    src_path: Path,
    original_filename: str,
    ext: str,
    mime_type: str,
    workspace_id: str,
    user_id: str,
    db: Session,
) -> Document:
    """Compute SHA-256, check duplicates, move to workspace storage, and create Document row."""
    sha = hashlib.sha256()
    size = 0
    with open(src_path, "rb") as f:
        while chunk := f.read(65536):
            sha.update(chunk)
            size += len(chunk)

    file_hash = sha.hexdigest()
    existing_dup = (
        db.query(Document)
        .filter(Document.workspace_id == workspace_id, Document.sha256_hash == file_hash, Document.status != "deleted")
        .first()
    )

    doc_id = str(uuid.uuid4())
    safe_name = sanitize_filename(original_filename)
    ws_dir = settings.storage_path / "uploads" / workspace_id
    ws_dir.mkdir(parents=True, exist_ok=True)
    dest_path = ws_dir / f"{doc_id}_{safe_name}"
    src_path.replace(dest_path)

    doc = Document(
        id=doc_id,
        workspace_id=workspace_id,
        uploaded_by_id=user_id,
        original_filename=original_filename[:500],
        safe_filename=safe_name,
        storage_path=str(dest_path),
        mime_type=mime_type,
        file_extension=ext.lstrip("."),
        file_size_bytes=size,
        sha256_hash=file_hash,
        is_duplicate=existing_dup is not None,
        duplicate_of_id=existing_dup.id if existing_dup else None,
        status="uploaded",
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)
    return doc


async def handle_uploaded_file(
    upload: UploadFile,
    workspace_id: str,
    user_id: str,
    db: Session,
) -> List[Document]:
    """Stream upload to temp file, validate magic bytes / ZIP safety, and persist Document records."""
    orig_name = upload.filename or "upload"
    ext = Path(orig_name).suffix.lower()
    max_bytes = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024

    temp_dir = settings.storage_path / "temp"
    temp_path = temp_dir / f"{uuid.uuid4().hex}{ext}"

    total_written = 0
    try:
        with open(temp_path, "wb") as out:
            while chunk := await upload.read(65536):
                total_written += len(chunk)
                if total_written > max_bytes:
                    raise HTTPException(
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        detail=f"File '{orig_name}' exceeds {settings.MAX_UPLOAD_SIZE_MB} MB limit",
                    )
                out.write(chunk)

        if total_written == 0:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"File '{orig_name}' is empty")

        with open(temp_path, "rb") as f:
            header = f.read(32)

        # Handle ZIP archives safely
        if ext == ".zip":
            if not header.startswith(b"PK\x03\x04"):
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid ZIP archive signature")
            return _extract_safe_zip(temp_path, workspace_id, user_id, db)

        if ext not in SUPPORTED_EXTENSIONS:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Unsupported file extension '{ext}' for '{orig_name}'",
            )

        valid, mime = detect_file_type_by_magic(header, ext)
        if not valid:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"File signature for '{orig_name}' does not match '{ext}'",
            )

        doc = _store_bytes_streamed(temp_path, orig_name, ext, mime, workspace_id, user_id, db)
        return [doc]
    finally:
        if temp_path.exists():
            try:
                temp_path.unlink()
            except OSError:
                pass


def _extract_safe_zip(zip_path: Path, workspace_id: str, user_id: str, db: Session) -> List[Document]:
    """Safely extract supported files from a ZIP archive with bomb & traversal protection."""
    created_docs: List[Document] = []
    max_extracted = settings.MAX_ARCHIVE_EXTRACTED_MB * 1024 * 1024
    total_uncompressed = 0
    temp_dir = settings.storage_path / "temp"

    try:
        with zipfile.ZipFile(zip_path, "r") as zf:
            infos = zf.infolist()
            if len(infos) > settings.MAX_BATCH_FILES:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"ZIP archive contains too many entries (max {settings.MAX_BATCH_FILES})",
                )
            for info in infos:
                if info.is_dir():
                    continue
                # Path traversal check
                posix_parts = PurePosixPath(info.filename.replace("\\", "/")).parts
                if ".." in posix_parts or info.filename.startswith("/") or ":" in info.filename:
                    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Unsafe path detected in ZIP archive")

                total_uncompressed += info.file_size
                if total_uncompressed > max_extracted:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail=f"ZIP archive exceeds maximum uncompressed size ({settings.MAX_ARCHIVE_EXTRACTED_MB} MB)",
                    )

                inner_name = posix_parts[-1] if posix_parts else "file"
                ext = Path(inner_name).suffix.lower()
                if ext not in SUPPORTED_EXTENSIONS:
                    continue

                inner_tmp = temp_dir / f"{uuid.uuid4().hex}{ext}"
                try:
                    with zf.open(info, "r") as src, open(inner_tmp, "wb") as dst:
                        written = 0
                        while chunk := src.read(65536):
                            written += len(chunk)
                            if written > max_extracted:
                                raise HTTPException(status_code=400, detail="ZIP entry exceeded size limit")
                            dst.write(chunk)
                    with open(inner_tmp, "rb") as f:
                        hdr = f.read(32)
                    valid, mime = detect_file_type_by_magic(hdr, ext)
                    if valid:
                        doc = _store_bytes_streamed(inner_tmp, inner_name, ext, mime, workspace_id, user_id, db)
                        created_docs.append(doc)
                finally:
                    if inner_tmp.exists():
                        try:
                            inner_tmp.unlink()
                        except OSError:
                            pass
    except zipfile.BadZipFile:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Corrupted ZIP archive")

    if not created_docs:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No supported documents found inside ZIP archive")
    return created_docs
