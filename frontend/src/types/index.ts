export interface User {
  id: string;
  email: string;
  full_name: string;
  is_superadmin: boolean;
  onboarding_completed: boolean;
  document_types_preference?: string[];
  industry?: string | null;
  monthly_volume?: string | null;
  plan_tier: string;
  created_at: string;
}

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  owner_id: string;
  plan_tier: string;
  retention_days: number;
  role?: string;
  document_count?: number;
  batch_count?: number;
  created_at: string;
}

export interface DocumentItem {
  id: string;
  original_filename: string;
  file_extension: string;
  file_size_bytes: number;
  page_count: number;
  is_scanned: boolean;
  document_category?: string;
  is_duplicate: boolean;
  status: string;
  created_at: string;
}

export interface SchemaFieldDef {
  id?: string;
  name: string;
  key?: string;
  description?: string;
  data_type: 'text' | 'integer' | 'decimal' | 'currency' | 'date' | 'email' | 'phone' | 'percentage' | 'boolean' | 'list' | 'identifier';
  is_required: boolean;
  alternative_labels: string[];
  validation_rules?: Record<string, unknown>;
  default_value?: string;
  extraction_instructions?: string;
  allow_multiple?: boolean;
  order_index?: number;
  sheet_name?: string;
}

export interface ExtractionSchema {
  id: string;
  workspace_id: string;
  name: string;
  description?: string;
  extraction_mode: string;
  natural_language_prompt?: string;
  record_cardinality: string;
  fields: SchemaFieldDef[];
}

export interface ExtractionBatch {
  id: string;
  workspace_id: string;
  schema_id: string;
  name: string;
  processing_mode: 'fast' | 'balanced' | 'deep';
  status: 'queued' | 'processing' | 'paused' | 'completed' | 'partially_completed' | 'failed' | 'cancelled';
  total_documents: number;
  completed_documents: number;
  failed_documents: number;
  review_required_documents: number;
  is_test_run: boolean;
  started_at?: string;
  completed_at?: string;
  created_at: string;
}

export interface CellEvidence {
  document_id?: string;
  page_number: number;
  raw_source_text?: string | null;
  bbox?: { x: number; y: number; w: number; h: number } | null;
}

export interface CellMeta {
  value: string | null;
  extracted_value: string | null;
  edited_value: string | null;
  is_edited: boolean;
  confidence: number | null;
  review_status: 'verified' | 'review_suggested' | 'manual_review_required' | 'missing' | 'approved';
  method: string;
  evidence: CellEvidence;
}

export interface GridResponse {
  batch: ExtractionBatch;
  sheet_name: string;
  available_sheets: string[];
  columns: { key: string; name: string; data_type: string; is_required: boolean }[];
  rows: Record<string, any>[];
  validation_issues: {
    id: string;
    record_id: string;
    field_key: string;
    severity: string;
    issue_code: string;
    message: string;
  }[];
}

export interface TemplateItem {
  id: string;
  workspace_id: string | null;
  name: string;
  category: string;
  description?: string;
  fields: SchemaFieldDef[];
  is_system: boolean;
  is_shared: boolean;
  usage_count: number;
}

export interface SystemCapabilities {
  ocr: {
    tesseract_available: boolean;
    tesseract_languages: string[];
    paddleocr_enabled: boolean;
    paddleocr_available: boolean;
  };
  ollama: {
    enabled: boolean;
    available: boolean;
    model: string;
    models: string[];
  };
  worker: {
    running: boolean;
    concurrency: number;
    active_jobs: number;
    backend: string;
  };
}
