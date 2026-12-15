"""Pydantic v2 schemas for machine breakdowns and required specifications."""

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field

UrgencyLevel = Literal["CRITICAL_LINE_DOWN", "HIGH_DEGRADED", "PLANNED_MAINTENANCE"]
BreakdownStatus = Literal[
    "OPEN",
    "MATCHING",
    "SOURCING_IN_PROGRESS",
    "PART_RESERVED",
    "IN_TRANSIT",
    "RECOVERED",
    "CANCELLED",
]


class RequiredSpecIn(BaseModel):
    spec_key: str = Field(min_length=1, max_length=64)
    spec_value_raw: str = Field(min_length=1, max_length=160)
    unit_canonical: Optional[str] = Field(default=None, max_length=24)
    tolerance_pct: Optional[float] = Field(default=None, ge=0.0, le=50.0)
    is_mandatory: bool = True


class RequiredSpecOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    spec_key: str
    spec_value_num: Optional[float]
    spec_value_text: Optional[str]
    unit_canonical: Optional[str]
    tolerance_pct: Optional[float]
    is_mandatory: bool


class BreakdownCreate(BaseModel):
    machine_name: str = Field(min_length=2, max_length=160)
    machine_model: Optional[str] = Field(default=None, max_length=120)
    production_line: Optional[str] = Field(default=None, max_length=120)
    part_name_requested: str = Field(min_length=2, max_length=200)
    category_code: str = Field(min_length=2, max_length=64)
    manufacturer_part_no_preferred: Optional[str] = Field(default=None, max_length=120)
    quantity_needed: int = Field(default=1, ge=1, le=1000)
    urgency: UrgencyLevel = "CRITICAL_LINE_DOWN"
    downtime_cost_per_hr: float = Field(default=1200.0, ge=0.0)
    currency: str = Field(default="USD", max_length=8)
    max_search_radius_km: float = Field(default=60.0, ge=1.0, le=500.0)
    allow_alternatives: bool = True
    notes: Optional[str] = None
    required_specs: list[RequiredSpecIn] = Field(default_factory=list)


class BreakdownUpdate(BaseModel):
    urgency: Optional[UrgencyLevel] = None
    max_search_radius_km: Optional[float] = Field(default=None, ge=1.0, le=500.0)
    allow_alternatives: Optional[bool] = None
    status: Optional[BreakdownStatus] = None
    notes: Optional[str] = None
    required_specs: Optional[list[RequiredSpecIn]] = None


class BreakdownOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    factory_id: int
    factory_name: Optional[str] = None
    request_code: str
    machine_name: str
    machine_model: Optional[str]
    production_line: Optional[str]
    part_name_requested: str
    category_code: str
    manufacturer_part_no_preferred: Optional[str]
    quantity_needed: int
    urgency: str
    downtime_cost_per_hr: float
    currency: str
    max_search_radius_km: float
    allow_alternatives: bool
    status: str
    notes: Optional[str]
    breakdown_started_at: datetime
    recovered_at: Optional[datetime]
    created_at: datetime
    required_specs: list[RequiredSpecOut] = Field(default_factory=list)


class ParseHintRequest(BaseModel):
    raw_text: str = Field(min_length=2, max_length=500)


class ParseHintResponse(BaseModel):
    suggested_category: Optional[str]
    suggested_mpn: Optional[str]
    suggested_specs: list[RequiredSpecIn]
    confidence_note: str
    requires_human_confirmation: bool = True
