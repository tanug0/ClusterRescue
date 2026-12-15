"""Pydantic v2 schemas for sourcing requests, supplier confirmations, and engineering sign-offs."""

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


class SourcingCreateRequest(BaseModel):
    breakdown_id: int
    match_report_id: int
    quantity_requested: int = Field(ge=1, le=1000)
    pickup_or_courier: Literal["EMERGENCY_PICKUP", "DEDICATED_COURIER", "INTERNAL_VAN"] = "EMERGENCY_PICKUP"
    urgency: str = "CRITICAL_LINE_DOWN"
    mode: Literal["RFQ", "DIRECT"] = "DIRECT"
    notes: Optional[str] = Field(default=None, max_length=1000)


class BatchRfqCreateRequest(BaseModel):
    breakdown_id: int
    match_report_ids: list[int] = Field(min_length=1, max_length=10)
    quantity_requested: int = Field(ge=1, le=1000)
    urgency: str = "CRITICAL_LINE_DOWN"
    pickup_or_courier: Literal["EMERGENCY_PICKUP", "DEDICATED_COURIER", "INTERNAL_VAN"] = "EMERGENCY_PICKUP"
    notes: Optional[str] = Field(default=None, max_length=1000)


class SubmitQuotationRequest(BaseModel):
    decision: Literal["QUOTED", "REJECTED"] = "QUOTED"
    confirmed_quantity: int = Field(default=0, ge=0, le=1000)
    unit_price: float = Field(default=0.0, ge=0.0)
    currency: str = Field(default="USD", max_length=8)
    estimated_dispatch_mins: int = Field(default=30, ge=0, le=10080)
    valid_duration_mins: int = Field(default=360, ge=15, le=10080)
    notes: Optional[str] = Field(default=None, max_length=1000)


class SupplierQuotationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    confirmed_quantity: int
    unit_price: float
    total_price: float
    currency: str
    estimated_dispatch_mins: int
    valid_until: datetime
    notes: Optional[str]
    status: str
    created_at: datetime


class SupplierConfirmationRequest(BaseModel):
    decision: Literal["CONFIRMED", "PARTIAL", "DECLINED"]
    physical_stock_verified: bool = True
    confirmed_quantity: int = Field(ge=0, le=1000)
    confirmed_condition: Literal["NEW", "REFURBISHED_TESTED", "USED_SERVICEABLE"] = "NEW"
    ready_for_dispatch_mins: int = Field(default=20, ge=0, le=1440)
    hold_duration_mins: int = Field(default=240, ge=15, le=2880)
    agreed_unit_price: Optional[float] = Field(default=None, ge=0.0)
    supplier_remarks: Optional[str] = Field(default=None, max_length=1000)


class EngineeringSignoffRequest(BaseModel):
    decision: Literal["APPROVED", "REJECTED"]
    checklist_verified: list[str] = Field(default_factory=list)
    justification_notes: str = Field(min_length=5, max_length=1500)


class SourcingEventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    from_status: Optional[str]
    to_status: str
    summary: str
    created_at: datetime


class SupplierConfirmationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    physical_stock_verified: bool
    confirmed_quantity: int
    confirmed_condition: str
    ready_for_dispatch_mins: int
    hold_valid_until: datetime
    supplier_remarks: Optional[str]
    decision: str
    created_at: datetime


class EngineeringSignoffOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    decision: str
    checklist_verified_json: str
    justification_notes: str
    created_at: datetime


class SourcingRequestOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    breakdown_id: int
    breakdown_code: Optional[str] = None
    machine_name: Optional[str] = None
    part_name: Optional[str] = None
    requester_factory_id: int
    requester_factory_name: Optional[str] = None
    supplier_factory_id: int
    supplier_factory_name: Optional[str] = None
    supplier_verification_status: str = "SIMULATED_DEMO"
    supplier_is_simulated: bool = False
    inventory_item_id: int
    part_sku: Optional[str] = None
    match_report_id: Optional[int]
    match_tier: Optional[str] = None
    compatibility_score: Optional[float] = None
    rfq_group_code: Optional[str] = None
    urgency: str = "CRITICAL_LINE_DOWN"
    quantity_requested: int
    status: str
    requires_engineering_signoff: bool
    has_engineering_approval: bool = False
    hold_expires_at: Optional[datetime]
    pickup_or_courier: str
    agreed_unit_price: Optional[float]
    notes: Optional[str]
    created_at: datetime
    updated_at: datetime
    quotations: list[SupplierQuotationOut] = Field(default_factory=list)
    confirmations: list[SupplierConfirmationOut] = Field(default_factory=list)
    signoffs: list[EngineeringSignoffOut] = Field(default_factory=list)
    events: list[SourcingEventOut] = Field(default_factory=list)
