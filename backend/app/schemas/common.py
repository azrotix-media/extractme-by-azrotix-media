"""Pydantic schemas for ExtractMe API."""

from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, EmailStr, Field


# --- Auth & User ---
class RegisterRequest(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=8, max_length=128)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


class OnboardingRequest(BaseModel):
    document_types: List[str] = Field(default_factory=list)
    industry: Optional[str] = None
    monthly_volume: Optional[str] = None
    skipped: bool = False


class UserOut(BaseModel):
    id: str
    email: str
    full_name: str
    is_superadmin: bool
    onboarding_completed: bool
    document_types_preference: Optional[List[str]] = None
    industry: Optional[str] = None
    monthly_volume: Optional[str] = None
    plan_tier: str
    created_at: datetime

    class Config:
        from_attributes = True


# --- Workspace ---
class WorkspaceCreate(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    description: Optional[str] = None


class WorkspaceOut(BaseModel):
    id: str
    name: str
    slug: str
    description: Optional[str]
    owner_id: str
    plan_tier: str
    retention_days: int
    role: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True


class MemberInviteRequest(BaseModel):
    email: EmailStr
    role: str = Field(default="editor", pattern="^(administrator|editor|reviewer|viewer)$")


class MemberRoleUpdate(BaseModel):
    role: str = Field(pattern="^(administrator|editor|reviewer|viewer)$")


# --- Schema & Fields ---
class SchemaFieldIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    key: Optional[str] = None
    description: Optional[str] = None
    data_type: str = Field(
        default="text",
        pattern="^(text|integer|decimal|currency|date|email|phone|percentage|boolean|list|identifier)$",
    )
    is_required: bool = False
    alternative_labels: List[str] = Field(default_factory=list)
    validation_rules: Dict[str, Any] = Field(default_factory=dict)
    default_value: Optional[str] = None
    extraction_instructions: Optional[str] = None
    allow_multiple: bool = False
    order_index: int = 0
    sheet_name: str = "Main"


class SchemaCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    description: Optional[str] = None
    extraction_mode: str = Field(
        default="custom_fields",
        pattern="^(natural_language|custom_fields|template|auto_discovery)$",
    )
    natural_language_prompt: Optional[str] = None
    record_cardinality: str = Field(
        default="one_per_document",
        pattern="^(one_per_document|multiple_per_document|merge_by_key)$",
    )
    merge_key_field: Optional[str] = None
    fields: List[SchemaFieldIn] = Field(default_factory=list)


class NaturalLanguageSchemaRequest(BaseModel):
    prompt: str = Field(min_length=5, max_length=2000)
    sample_document_ids: List[str] = Field(default_factory=list)


class AutoDiscoverSchemaRequest(BaseModel):
    document_ids: List[str] = Field(min_length=1, max_length=10)


# --- Extraction Batch ---
class BatchCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    schema_id: str
    document_ids: List[str] = Field(min_length=1)
    processing_mode: str = Field(default="balanced", pattern="^(fast|balanced|deep)$")
    is_test_run: bool = False


# --- Spreadsheet Cell & Bulk Cleaning ---
class CellEditRequest(BaseModel):
    record_id: str
    field_key: str
    new_value: Optional[str] = None
    review_status: Optional[str] = None


class BulkCleanRequest(BaseModel):
    operation: str = Field(
        pattern="^(trim_whitespace|standardize_names|standardize_phones|normalize_dates|normalize_numbers|normalize_currency|find_replace|remove_duplicates|remove_empty_rows|standardize_capitalization|calculated_column)$"
    )
    field_keys: List[str] = Field(default_factory=list)
    params: Dict[str, Any] = Field(default_factory=dict)
    preview_only: bool = True


class ExportRequest(BaseModel):
    format: str = Field(default="xlsx", pattern="^(xlsx|csv|json|tsv)$")
    include_confidence: bool = False
    include_source_filename: bool = True
    include_page_numbers: bool = False
    include_review_status: bool = False
    include_original_values: bool = False
    sheet_name: Optional[str] = None


# --- Templates ---
class TemplateCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    category: str = "general_document"
    description: Optional[str] = None
    fields: List[SchemaFieldIn] = Field(default_factory=list)
    rules: Dict[str, Any] = Field(default_factory=dict)
    is_shared: bool = True


# --- API Keys ---
class APIKeyCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    scopes: List[str] = Field(default_factory=lambda: ["read", "write", "extract", "export"])
