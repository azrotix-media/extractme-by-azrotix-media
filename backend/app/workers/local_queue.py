"""Persistent SQLite-backed background job worker for document extraction."""

import json
import threading
import time
import psutil
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from app.core.config import settings
from app.core.database import SessionLocal
from app.extraction.pipeline import extract_document_records, inspect_and_extract_pages
from app.models import (
    Document,
    DocumentPage,
    ExtractedRecord,
    ExtractedValue,
    ExtractionBatch,
    ExtractionSchema,
    OCRResult,
    ProcessingJob,
    SchemaField,
    SourceEvidence,
    UsageRecord,
    ValidationIssue,
)
from app.validation.cleaner import validate_record_values


class LocalBackgroundWorker:
    """Thread-pool worker polling persistent ProcessingJob rows with checkpoint recovery."""

    def __init__(self, concurrency: int = 2):
        self.concurrency = max(1, concurrency)
        self._stop_event = threading.Event()
        self._thread: Optional[threading.Thread] = None
        self._executor: Optional[ThreadPoolExecutor] = None
        self._active_jobs = set()
        self._lock = threading.Lock()

    def start(self) -> None:
        if self._thread and self._thread.is_alive():
            return
        self._recover_interrupted_jobs()
        self._stop_event.clear()
        self._executor = ThreadPoolExecutor(max_workers=self.concurrency, thread_name_prefix="extractme-worker")
        self._thread = threading.Thread(target=self._poll_loop, daemon=True, name="extractme-poller")
        self._thread.start()

    def stop(self) -> None:
        self._stop_event.set()
        if self._executor:
            self._executor.shutdown(wait=False)
        if self._thread:
            self._thread.join(timeout=3)

    def status(self) -> dict:
        with self._lock:
            active_count = len(self._active_jobs)
        return {
            "running": bool(self._thread and self._thread.is_alive()),
            "concurrency": self.concurrency,
            "active_jobs": active_count,
            "backend": "celery" if settings.USE_CELERY else "local_persistent_queue",
        }

    def _recover_interrupted_jobs(self) -> None:
        """Reset any jobs left in 'processing' state after an unclean restart."""
        db = SessionLocal()
        try:
            interrupted = db.query(ProcessingJob).filter(ProcessingJob.status == "processing").all()
            for job in interrupted:
                job.status = "queued"
            db.commit()
        finally:
            db.close()

    def _poll_loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                self._dispatch_available()
            except Exception:
                pass
            time.sleep(0.8)

    def _dispatch_available(self) -> None:
        # Hardware-aware memory protection: avoid OOM on constrained devices
        if psutil.virtual_memory().percent >= settings.MAX_MEMORY_PERCENT:
            return
        with self._lock:
            capacity = self.concurrency - len(self._active_jobs)
        if capacity <= 0:
            return

        db = SessionLocal()
        try:
            jobs = (
                db.query(ProcessingJob)
                .join(ExtractionBatch, ProcessingJob.batch_id == ExtractionBatch.id)
                .filter(
                    ProcessingJob.status == "queued",
                    ExtractionBatch.status.in_(["queued", "processing"]),
                )
                .order_by(ProcessingJob.created_at.asc())
                .limit(capacity)
                .all()
            )
            for job in jobs:
                with self._lock:
                    if job.id in self._active_jobs:
                        continue
                    self._active_jobs.add(job.id)
                job.status = "processing"
                job.started_at = datetime.now(timezone.utc)
                job.attempts += 1
                batch = db.query(ExtractionBatch).filter(ExtractionBatch.id == job.batch_id).first()
                if batch and batch.status == "queued":
                    batch.status = "processing"
                    batch.started_at = datetime.now(timezone.utc)
                db.commit()
                self._executor.submit(self._run_job, job.id)
        finally:
            db.close()

    def _run_job(self, job_id: str) -> None:
        t0 = time.monotonic()
        db = SessionLocal()
        try:
            job = db.query(ProcessingJob).filter(ProcessingJob.id == job_id).first()
            if not job or job.status == "cancelled":
                return

            batch = db.query(ExtractionBatch).filter(ExtractionBatch.id == job.batch_id).first()
            doc = db.query(Document).filter(Document.id == job.document_id).first()
            schema = db.query(ExtractionSchema).filter(ExtractionSchema.id == batch.schema_id).first() if batch else None
            if not batch or not doc or not schema:
                if job:
                    job.status = "failed"
                    job.error_message = "Missing batch, document, or schema"
                    db.commit()
                return

            if batch.status in {"cancelled", "paused"}:
                job.status = "cancelled" if batch.status == "cancelled" else "queued"
                db.commit()
                return

            fields = (
                db.query(SchemaField)
                .filter(SchemaField.schema_id == schema.id)
                .order_by(SchemaField.order_index.asc())
                .all()
            )
            schema_fields = [
                {
                    "id": f.id,
                    "name": f.name,
                    "key": f.key,
                    "data_type": f.data_type,
                    "is_required": f.is_required,
                    "alternative_labels": json.loads(f.alternative_labels or "[]"),
                    "validation_rules": json.loads(f.validation_rules or "{}"),
                    "default_value": f.default_value,
                    "extraction_instructions": f.extraction_instructions,
                    "sheet_name": f.sheet_name,
                }
                for f in fields
            ]

            # Stage A-D: Inspection & OCR
            job.checkpoint_stage = "ocr"
            db.commit()

            inspection = inspect_and_extract_pages(
                file_path=Path(doc.storage_path),
                file_ext=doc.file_extension,
                doc_id=doc.id,
                workspace_id=doc.workspace_id,
                processing_mode=batch.processing_mode,
            )

            doc.page_count = inspection["page_count"]
            doc.is_scanned = inspection["is_scanned"]
            doc.has_embedded_text = inspection["has_embedded_text"]
            doc.document_category = inspection["category"]

            # Persist pages & OCR results (idempotent replace)
            db.query(DocumentPage).filter(DocumentPage.document_id == doc.id).delete()
            db.flush()
            for p in inspection["pages"]:
                page_row = DocumentPage(
                    document_id=doc.id,
                    page_number=p["page_number"],
                    width_px=p.get("width_px"),
                    height_px=p.get("height_px"),
                    image_quality_score=p.get("image_quality_score"),
                    embedded_text=p["text"] if p["engine"] == "direct_text" else None,
                    preview_image_path=p.get("preview_image_path"),
                )
                db.add(page_row)
                db.flush()
                db.add(
                    OCRResult(
                        page_id=page_row.id,
                        engine=p["engine"],
                        language="eng",
                        full_text=p["text"],
                        mean_confidence=p.get("mean_confidence"),
                        words_json=json.dumps(p.get("words", [])),
                        tables_json=json.dumps(p.get("tables", [])),
                    )
                )

            # Stage F-I: Extraction
            job.checkpoint_stage = "extraction"
            db.commit()

            extracted_records = extract_document_records(
                inspection=inspection,
                schema_fields=schema_fields,
                processing_mode=batch.processing_mode,
                record_cardinality=schema.record_cardinality,
            )

            # Idempotent clean previous records for this batch+doc
            db.query(ExtractedRecord).filter(
                ExtractedRecord.batch_id == batch.id, ExtractedRecord.document_id == doc.id
            ).delete()
            db.flush()

            doc_needs_review = False
            for r_idx, rec_data in enumerate(extracted_records):
                if rec_data["review_status"] == "needs_review":
                    doc_needs_review = True
                rec = ExtractedRecord(
                    workspace_id=doc.workspace_id,
                    batch_id=batch.id,
                    document_id=doc.id,
                    sheet_name=rec_data["sheet_name"],
                    row_index=r_idx,
                    review_status=rec_data["review_status"],
                    overall_confidence=rec_data["overall_confidence"],
                )
                db.add(rec)
                db.flush()

                flat_vals = {}
                for f_key, val_data in rec_data["values"].items():
                    flat_vals[f_key] = val_data["value"]
                    ev_row = ExtractedValue(
                        record_id=rec.id,
                        field_key=f_key,
                        extracted_value=val_data["value"],
                        extraction_method=val_data["method"],
                        confidence=val_data["confidence"],
                        review_status=val_data["review_status"],
                    )
                    db.add(ev_row)
                    db.flush()
                    if val_data.get("raw_source_text") or val_data.get("bbox"):
                        bbox = val_data.get("bbox") or {}
                        db.add(
                            SourceEvidence(
                                extracted_value_id=ev_row.id,
                                document_id=doc.id,
                                page_number=val_data.get("page_number", 1),
                                raw_source_text=val_data.get("raw_source_text"),
                                bbox_x=bbox.get("x"),
                                bbox_y=bbox.get("y"),
                                bbox_w=bbox.get("w"),
                                bbox_h=bbox.get("h"),
                            )
                        )

                if rec_data["sheet_name"] == "Main":
                    issues = validate_record_values(flat_vals, schema_fields)
                    for iss in issues:
                        db.add(
                            ValidationIssue(
                                batch_id=batch.id,
                                record_id=rec.id,
                                field_key=iss["field_key"],
                                severity=iss["severity"],
                                issue_code=iss["issue_code"],
                                message=iss["message"],
                            )
                        )

            doc.status = "extracted"
            job.checkpoint_stage = "saved"
            job.status = "completed"
            job.completed_at = datetime.now(timezone.utc)
            job.processing_ms = int((time.monotonic() - t0) * 1000)

            # Update usage stats
            month = datetime.now(timezone.utc).strftime("%Y-%m")
            usage = (
                db.query(UsageRecord)
                .filter(UsageRecord.workspace_id == doc.workspace_id, UsageRecord.period_month == month)
                .first()
            )
            if not usage:
                usage = UsageRecord(workspace_id=doc.workspace_id, period_month=month)
                db.add(usage)
            usage.pages_processed += doc.page_count
            usage.records_extracted += len(extracted_records)

            db.commit()
            self._refresh_batch_counters(db, batch.id)

        except Exception as exc:
            db.rollback()
            job = db.query(ProcessingJob).filter(ProcessingJob.id == job_id).first()
            if job:
                if job.attempts < job.max_attempts:
                    job.status = "queued"
                    job.error_message = str(exc)[:500]
                else:
                    job.status = "failed"
                    job.error_message = str(exc)[:500]
                    job.completed_at = datetime.now(timezone.utc)
                db.commit()
                self._refresh_batch_counters(db, job.batch_id)
        finally:
            db.close()
            with self._lock:
                self._active_jobs.discard(job_id)

    def _refresh_batch_counters(self, db, batch_id: str) -> None:
        batch = db.query(ExtractionBatch).filter(ExtractionBatch.id == batch_id).first()
        if not batch:
            return
        jobs = db.query(ProcessingJob).filter(ProcessingJob.batch_id == batch_id).all()
        completed = sum(1 for j in jobs if j.status == "completed")
        failed = sum(1 for j in jobs if j.status == "failed")
        pending = sum(1 for j in jobs if j.status in {"queued", "processing"})
        review_docs = (
            db.query(ExtractedRecord)
            .filter(ExtractedRecord.batch_id == batch_id, ExtractedRecord.review_status == "needs_review")
            .count()
        )
        batch.completed_documents = completed
        batch.failed_documents = failed
        batch.review_required_documents = review_docs

        if batch.status not in {"cancelled", "paused"} and pending == 0:
            if failed == 0:
                batch.status = "completed"
            elif completed > 0:
                batch.status = "partially_completed"
            else:
                batch.status = "failed"
            batch.completed_at = datetime.now(timezone.utc)
        db.commit()


worker_instance = LocalBackgroundWorker(concurrency=settings.WORKER_CONCURRENCY)
