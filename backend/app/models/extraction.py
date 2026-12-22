"""ExtractionSchema, SchemaField, ExtractionBatch, ProcessingJob, ExtractedRecord, ExtractedValue, SourceEvidence, SpreadsheetRevision, ValidationIssue."""

from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import relationship

from app.core.database import Base
from app.models.user import new_uuid, utcnow


class ExtractionSchema(Base):
    __tablename__ = "extraction_schemas"

    id = Column(String(36), primary_key=True, default=new_uuid)
    workspace_id = Column(String(36), ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(160), nullable=False)
    description = Column(Text, nullable=True)
    extraction_mode = Column(String(32), default="custom_fields", nullable=False)  # natural_language, custom_fields, template, auto_discovery
    natural_language_prompt = Column(Text, nullable=True)
    record_cardinality = Column(String(32), default="one_per_document", nullable=False)  # one_per_document, multiple_per_document, merge_by_key
    merge_key_field = Column(String(120), nullable=True)
    created_by_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    workspace = relationship("Workspace", back_populates="schemas")
    fields = relationship("SchemaField", back_populates="schema", cascade="all, delete-orphan", order_by="SchemaField.order_index")


class SchemaField(Base):
    __tablename__ = "schema_fields"

    id = Column(String(36), primary_key=True, default=new_uuid)
    schema_id = Column(String(36), ForeignKey("extraction_schemas.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(120), nullable=False)
    key = Column(String(120), nullable=False)
    description = Column(Text, nullable=True)
    # text, integer, decimal, currency, date, email, phone, percentage, boolean, list, identifier
    data_type = Column(String(32), default="text", nullable=False)
    is_required = Column(Boolean, default=False, nullable=False)
    alternative_labels = Column(Text, default="[]", nullable=False)  # JSON array
    validation_rules = Column(Text, default="{}", nullable=False)  # JSON object (regex, min, max, enum)
    default_value = Column(String(255), nullable=True)
    extraction_instructions = Column(Text, nullable=True)
    allow_multiple = Column(Boolean, default=False, nullable=False)
    order_index = Column(Integer, default=0, nullable=False)
    sheet_name = Column(String(120), default="Main", nullable=False)  # Supports multi-sheet (e.g. Line Items)

    schema = relationship("ExtractionSchema", back_populates="fields")


class ExtractionBatch(Base):
    __tablename__ = "extraction_batches"

    id = Column(String(36), primary_key=True, default=new_uuid)
    workspace_id = Column(String(36), ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    schema_id = Column(String(36), ForeignKey("extraction_schemas.id", ondelete="SET NULL"), nullable=True, index=True)
    name = Column(String(200), nullable=False)
    processing_mode = Column(String(32), default="balanced", nullable=False)  # fast, balanced, deep
    # queued, processing, paused, completed, partially_completed, failed, cancelled
    status = Column(String(32), default="queued", nullable=False, index=True)
    total_documents = Column(Integer, default=0, nullable=False)
    completed_documents = Column(Integer, default=0, nullable=False)
    failed_documents = Column(Integer, default=0, nullable=False)
    review_required_documents = Column(Integer, default=0, nullable=False)
    is_test_run = Column(Boolean, default=False, nullable=False)
    created_by_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    started_at = Column(DateTime(timezone=True), nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    workspace = relationship("Workspace", back_populates="batches")
    jobs = relationship("ProcessingJob", back_populates="batch", cascade="all, delete-orphan")
    records = relationship("ExtractedRecord", back_populates="batch", cascade="all, delete-orphan")


class ProcessingJob(Base):
    __tablename__ = "processing_jobs"

    id = Column(String(36), primary_key=True, default=new_uuid)
    batch_id = Column(String(36), ForeignKey("extraction_batches.id", ondelete="CASCADE"), nullable=False, index=True)
    document_id = Column(String(36), ForeignKey("documents.id", ondelete="CASCADE"), nullable=False, index=True)
    # queued, processing, completed, failed, cancelled
    status = Column(String(32), default="queued", nullable=False, index=True)
    checkpoint_stage = Column(String(32), default="pending", nullable=False)  # pending, inspected, ocr, rules, ai, saved
    attempts = Column(Integer, default=0, nullable=False)
    max_attempts = Column(Integer, default=3, nullable=False)
    error_message = Column(Text, nullable=True)
    processing_ms = Column(Integer, nullable=True)
    started_at = Column(DateTime(timezone=True), nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    batch = relationship("ExtractionBatch", back_populates="jobs")
    document = relationship("Document")

    __table_args__ = (
        Index("ix_jobs_status_created", "status", "created_at"),
    )


class ExtractedRecord(Base):
    __tablename__ = "extracted_records"

    id = Column(String(36), primary_key=True, default=new_uuid)
    workspace_id = Column(String(36), ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    batch_id = Column(String(36), ForeignKey("extraction_batches.id", ondelete="CASCADE"), nullable=False, index=True)
    document_id = Column(String(36), ForeignKey("documents.id", ondelete="CASCADE"), nullable=True, index=True)
    parent_record_id = Column(String(36), ForeignKey("extracted_records.id", ondelete="CASCADE"), nullable=True)
    sheet_name = Column(String(120), default="Main", nullable=False)
    row_index = Column(Integer, default=0, nullable=False)
    review_status = Column(String(32), default="pending", nullable=False)  # pending, approved, needs_review, rejected
    assigned_reviewer_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    overall_confidence = Column(Float, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    batch = relationship("ExtractionBatch", back_populates="records")
    document = relationship("Document")
    values = relationship("ExtractedValue", back_populates="record", cascade="all, delete-orphan")


class ExtractedValue(Base):
    __tablename__ = "extracted_values"

    id = Column(String(36), primary_key=True, default=new_uuid)
    record_id = Column(String(36), ForeignKey("extracted_records.id", ondelete="CASCADE"), nullable=False, index=True)
    field_key = Column(String(120), nullable=False, index=True)
    # Original extracted value preserved separately from user edits
    extracted_value = Column(Text, nullable=True)
    edited_value = Column(Text, nullable=True)
    is_edited = Column(Boolean, default=False, nullable=False)
    extraction_method = Column(String(32), default="rule", nullable=False)  # direct_rule, regex, fuzzy_label, table, local_ai, manual, calculated
    confidence = Column(Float, nullable=True)  # 0..100 heuristic score
    review_status = Column(String(32), default="pending", nullable=False)  # verified, review_suggested, manual_review_required, missing, approved
    edited_by_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    record = relationship("ExtractedRecord", back_populates="values")
    evidence = relationship("SourceEvidence", back_populates="extracted_value", cascade="all, delete-orphan")

    __table_args__ = (
        Index("ix_ext_val_rec_field", "record_id", "field_key"),
    )


class SourceEvidence(Base):
    __tablename__ = "source_evidence"

    id = Column(String(36), primary_key=True, default=new_uuid)
    extracted_value_id = Column(String(36), ForeignKey("extracted_values.id", ondelete="CASCADE"), nullable=False, index=True)
    document_id = Column(String(36), ForeignKey("documents.id", ondelete="CASCADE"), nullable=False)
    page_number = Column(Integer, default=1, nullable=False)
    raw_source_text = Column(Text, nullable=True)
    bbox_x = Column(Float, nullable=True)
    bbox_y = Column(Float, nullable=True)
    bbox_w = Column(Float, nullable=True)
    bbox_h = Column(Float, nullable=True)
    evidence_ref = Column(String(255), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    extracted_value = relationship("ExtractedValue", back_populates="evidence")


class SpreadsheetRevision(Base):
    __tablename__ = "spreadsheet_revisions"

    id = Column(String(36), primary_key=True, default=new_uuid)
    batch_id = Column(String(36), ForeignKey("extraction_batches.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    action_type = Column(String(64), nullable=False)  # cell_edit, bulk_clean, row_add, row_delete, col_add, calculate
    summary = Column(String(512), nullable=False)
    diff_json = Column(Text, nullable=False)  # JSON snapshot for undo/audit
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class ValidationIssue(Base):
    __tablename__ = "validation_issues"

    id = Column(String(36), primary_key=True, default=new_uuid)
    batch_id = Column(String(36), ForeignKey("extraction_batches.id", ondelete="CASCADE"), nullable=False, index=True)
    record_id = Column(String(36), ForeignKey("extracted_records.id", ondelete="CASCADE"), nullable=False, index=True)
    field_key = Column(String(120), nullable=False)
    severity = Column(String(16), default="warning", nullable=False)  # error, warning, info
    issue_code = Column(String(64), nullable=False)
    message = Column(String(512), nullable=False)
    is_resolved = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
