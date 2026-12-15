"""Pydantic v2 schemas for factory profiles and updates."""

from datetime import datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field


class FactoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    registration_code: str
    industry_sector: str
    city: str
    state: str
    address: str
    latitude: float
    longitude: float
    operating_hours: str
    emergency_dispatch_available: bool
    default_downtime_cost_per_hr: float
    currency: str
    contact_name: str
    contact_phone: str
    contact_email: str
    verification_status: str
    selected_plan: str = "STARTER"
    is_simulated: bool
    created_at: datetime
    public_inventory_count: int = 0
    total_available_units: int = 0


class FactoryUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=160)
    industry_sector: Optional[str] = Field(default=None, min_length=2, max_length=100)
    city: Optional[str] = Field(default=None, min_length=2, max_length=80)
    state: Optional[str] = Field(default=None, min_length=2, max_length=80)
    address: Optional[str] = Field(default=None, min_length=4, max_length=300)
    latitude: Optional[float] = Field(default=None, ge=-90.0, le=90.0)
    longitude: Optional[float] = Field(default=None, ge=-180.0, le=180.0)
    operating_hours: Optional[str] = Field(default=None, max_length=100)
    emergency_dispatch_available: Optional[bool] = None
    default_downtime_cost_per_hr: Optional[float] = Field(default=None, ge=0.0)
    contact_name: Optional[str] = Field(default=None, max_length=120)
    contact_phone: Optional[str] = Field(default=None, max_length=40)
    contact_email: Optional[str] = Field(default=None, max_length=160)
