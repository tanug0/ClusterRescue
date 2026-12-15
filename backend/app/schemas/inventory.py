"""Pydantic v2 schemas for industrial inventory items and technical specs."""

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator

ConditionType = Literal["NEW", "REFURBISHED_TESTED", "USED_SERVICEABLE"]
VisibilityTier = Literal["PRIVATE_INTERNAL", "RFQ_ONLY", "CLUSTER_PARTNERS", "NETWORK_PUBLIC"]
OperationalState = Literal["AVAILABLE", "LOW_STOCK", "RESERVED", "UNAVAILABLE", "STALE"]


class SpecAttributeIn(BaseModel):
    spec_key: str = Field(min_length=1, max_length=64)
    spec_value_raw: str = Field(min_length=1, max_length=160)
    unit_canonical: Optional[str] = Field(default=None, max_length=24)


class SpecAttributeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    spec_key: str
    spec_value_raw: str
    spec_value_num: Optional[float]
    spec_value_text: Optional[str]
    unit_canonical: Optional[str]
    is_normalized: bool


class InventoryItemCreate(BaseModel):
    sku: str = Field(min_length=1, max_length=80)
    part_name: str = Field(min_length=2, max_length=200)
    category_code: str = Field(min_length=2, max_length=64)
    manufacturer: Optional[str] = Field(default=None, max_length=120)
    manufacturer_part_no: Optional[str] = Field(default=None, max_length=120)
    condition: ConditionType = "NEW"
    quantity_on_hand: int = Field(ge=0)
    quantity_reserved: int = Field(default=0, ge=0)
    unit_of_measure: str = Field(default="EA", max_length=24)
    unit_price_estimate: Optional[float] = Field(default=None, ge=0.0)
    currency: str = Field(default="USD", max_length=8)
    visibility_tier: VisibilityTier = "CLUSTER_PARTNERS"
    is_critical_safety_stock: bool = False
    handling_lead_time_mins: int = Field(default=30, ge=0, le=1440)
    warehouse_zone: Optional[str] = Field(default=None, max_length=80)
    internal_notes: Optional[str] = None
    specs: list[SpecAttributeIn] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_quantities(self) -> "InventoryItemCreate":
        if self.quantity_reserved > self.quantity_on_hand:
            raise ValueError("quantity_reserved cannot exceed quantity_on_hand")
        return self


class InventoryItemUpdate(BaseModel):
    part_name: Optional[str] = Field(default=None, min_length=2, max_length=200)
    category_code: Optional[str] = Field(default=None, min_length=2, max_length=64)
    manufacturer: Optional[str] = Field(default=None, max_length=120)
    manufacturer_part_no: Optional[str] = Field(default=None, max_length=120)
    condition: Optional[ConditionType] = None
    quantity_on_hand: Optional[int] = Field(default=None, ge=0)
    unit_of_measure: Optional[str] = Field(default=None, max_length=24)
    unit_price_estimate: Optional[float] = Field(default=None, ge=0.0)
    visibility_tier: Optional[VisibilityTier] = None
    is_critical_safety_stock: Optional[bool] = None
    handling_lead_time_mins: Optional[int] = Field(default=None, ge=0, le=1440)
    warehouse_zone: Optional[str] = Field(default=None, max_length=80)
    internal_notes: Optional[str] = None
    specs: Optional[list[SpecAttributeIn]] = None


class InventoryItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    factory_id: int
    factory_name: Optional[str] = None
    factory_city: Optional[str] = None
    sku: str
    part_name: str
    category_code: str
    manufacturer: Optional[str]
    manufacturer_part_no: Optional[str]
    condition: str
    quantity_on_hand: int
    quantity_reserved: int
    quantity_available: int
    unit_of_measure: str
    unit_price_estimate: Optional[float]
    currency: str
    visibility_tier: str
    is_critical_safety_stock: bool
    handling_lead_time_mins: int
    warehouse_zone: Optional[str]
    internal_notes: Optional[str]
    spec_completeness_pct: float
    operational_state: str = "AVAILABLE"
    is_simulated: bool
    updated_at: datetime
    specs: list[SpecAttributeOut] = Field(default_factory=list)
