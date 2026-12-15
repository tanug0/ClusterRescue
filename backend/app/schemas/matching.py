"""Pydantic v2 schemas for deterministic compatibility matching & Explainable Match Intelligence Reports."""

from datetime import datetime
from typing import Any, Optional

from pydantic import BaseModel, Field


class SpecComparisonRow(BaseModel):
    spec_key: str
    required_display: str
    candidate_display: Optional[str]
    status: str  # MATCH | EXCEEDS_SPEC | WITHIN_TOLERANCE | DIFFERENCE_REVIEW | MISSING | MISMATCH
    is_mandatory: bool
    impact_note: str


class RecoveryProjection(BaseModel):
    distance_km: float
    confirm_estimate_mins: int
    handling_mins: int
    transit_mins: int
    total_recovery_mins: int
    oem_baseline_mins: int
    hours_saved: float
    estimated_downtime_saved: float
    currency: str


class MatchCandidateOut(BaseModel):
    report_id: int
    breakdown_id: int
    inventory_item_id: int
    supplier_factory_id: int
    supplier_factory_name: str
    supplier_city: str
    supplier_verification_status: str = "SIMULATED_DEMO"
    supplier_is_simulated: bool
    supplier_emergency_dispatch: bool
    part_sku: str
    part_name: str
    category_code: Optional[str] = None
    manufacturer: Optional[str]
    manufacturer_part_no: Optional[str]
    condition: str
    quantity_available: int
    quantity_needed: int
    is_critical_safety_stock: bool
    unit_price_estimate: Optional[float]
    currency: str
    match_tier: str  # EXACT_MATCH | POTENTIAL_ALTERNATIVE | INCOMPATIBLE
    classification_reason: str = ""
    mandatory_specs_matched: int = 0
    mandatory_specs_total: int = 0
    compatibility_score: float
    recovery_score: float
    requires_engineering_signoff: bool
    spec_completeness_pct: float
    matched_specs: list[SpecComparisonRow]
    technical_differences: list[SpecComparisonRow]
    missing_specs: list[SpecComparisonRow]
    disqualifiers: list[str]
    stock_and_safety_flags: list[str]
    verification_checklist: list[str]
    recovery_projection: RecoveryProjection
    generated_at: datetime


class MatchExecutionResponse(BaseModel):
    breakdown_id: int
    request_code: str
    total_evaluated: int
    exact_matches: list[MatchCandidateOut]
    potential_alternatives: list[MatchCandidateOut]
    incompatible_summary: list[dict[str, Any]] = Field(default_factory=list)
    methodology_note: str
