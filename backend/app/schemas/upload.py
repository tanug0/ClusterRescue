"""Pydantic v2 schemas for Excel/CSV upload staging, cleaning preview, and commit."""

from datetime import datetime
from typing import Any, Optional

from pydantic import BaseModel, ConfigDict, Field


class UploadIssueOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    row_number: int
    severity: str
    field_name: str
    original_value: Optional[str]
    cleaned_value: Optional[str]
    message: str


class StagedRowPreview(BaseModel):
    row_number: int
    status: str  # VALID | CLEANED | ERROR
    cleaned_data: dict[str, Any]
    specs: list[dict[str, Any]]
    issues: list[dict[str, Any]]


class UploadBatchOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    factory_id: int
    filename: str
    file_type: str
    status: str
    total_rows: int
    valid_rows: int
    cleaned_rows: int
    error_rows: int
    detected_columns: list[str] = Field(default_factory=list)
    column_mapping: dict[str, str] = Field(default_factory=dict)
    preview_rows: list[StagedRowPreview] = Field(default_factory=list)
    issues: list[UploadIssueOut] = Field(default_factory=list)
    created_at: datetime
    committed_at: Optional[datetime] = None


class UploadCommitRequest(BaseModel):
    skip_error_rows: bool = True
    visibility_tier_default: str = "CLUSTER_PARTNERS"
    column_mapping_override: Optional[dict[str, str]] = None
