"""Document, DocumentPage, and OCRResult database models."""

from sqlalchemy import BigInteger, Boolean, Column, DateTime, Float, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import relationship

from app.core.database import Base
from app.models.user import new_uuid, utcnow


class Document(Base):
    __tablename__ = "documents"

    id = Column(String(36), primary_key=True, default=new_uuid)
    workspace_id = Column(String(36), ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    uploaded_by_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    original_filename = Column(String(512), nullable=False)
    safe_filename = Column(String(512), nullable=False)
    storage_path = Column(String(1024), nullable=False)
    mime_type = Column(String(128), nullable=False)
    file_extension = Column(String(16), nullable=False)
    file_size_bytes = Column(BigInteger, nullable=False)
    sha256_hash = Column(String(64), nullable=False, index=True)

    # Inspection metadata
    page_count = Column(Integer, default=1, nullable=False)
    is_scanned = Column(Boolean, default=False, nullable=False)
    has_embedded_text = Column(Boolean, default=False, nullable=False)
    detected_language = Column(String(32), default="eng", nullable=True)
    document_category = Column(String(64), default="general_document", nullable=True)
    status = Column(String(32), default="uploaded", nullable=False)  # uploaded, inspected, ocr_done, extracted, failed, deleted
    error_message = Column(Text, nullable=True)
    is_duplicate = Column(Boolean, default=False, nullable=False)
    duplicate_of_id = Column(String(36), ForeignKey("documents.id", ondelete="SET NULL"), nullable=True)

    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    workspace = relationship("Workspace", back_populates="documents")
    pages = relationship("DocumentPage", back_populates="document", cascade="all, delete-orphan", order_by="DocumentPage.page_number")

    __table_args__ = (
        Index("ix_documents_ws_hash", "workspace_id", "sha256_hash"),
        Index("ix_documents_ws_status", "workspace_id", "status"),
    )


class DocumentPage(Base):
    __tablename__ = "document_pages"

    id = Column(String(36), primary_key=True, default=new_uuid)
    document_id = Column(String(36), ForeignKey("documents.id", ondelete="CASCADE"), nullable=False, index=True)
    page_number = Column(Integer, nullable=False)
    width_px = Column(Integer, nullable=True)
    height_px = Column(Integer, nullable=True)
    rotation_degrees = Column(Integer, default=0, nullable=False)
    image_quality_score = Column(Float, nullable=True)
    embedded_text = Column(Text, nullable=True)
    preview_image_path = Column(String(1024), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    document = relationship("Document", back_populates="pages")
    ocr_results = relationship("OCRResult", back_populates="page", cascade="all, delete-orphan")

    __table_args__ = (
        Index("ix_doc_pages_doc_num", "document_id", "page_number"),
    )


class OCRResult(Base):
    __tablename__ = "ocr_results"

    id = Column(String(36), primary_key=True, default=new_uuid)
    page_id = Column(String(36), ForeignKey("document_pages.id", ondelete="CASCADE"), nullable=False, index=True)
    engine = Column(String(32), nullable=False)  # tesseract, paddleocr, direct_text
    language = Column(String(32), default="eng", nullable=False)
    full_text = Column(Text, nullable=False)
    mean_confidence = Column(Float, nullable=True)
    words_json = Column(Text, nullable=True)  # JSON list of {text, x, y, w, h, conf, block}
    tables_json = Column(Text, nullable=True)  # JSON list of extracted tables
    processing_ms = Column(Integer, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    page = relationship("DocumentPage", back_populates="ocr_results")
