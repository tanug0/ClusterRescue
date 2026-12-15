"""Pydantic v2 schemas for authentication and user accounts."""

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field

UserRole = Literal[
    "FACTORY_OPERATOR",
    "MAINTENANCE_ENGINEER",
    "SUPPLIER_MANAGER",
    "PLATFORM_ADMIN",
]


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)


class RegisterFactoryRequest(BaseModel):
    # User fields
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    role: Literal["FACTORY_OPERATOR", "MAINTENANCE_ENGINEER", "SUPPLIER_MANAGER"] = "FACTORY_OPERATOR"

    # Factory fields
    factory_name: str = Field(min_length=2, max_length=160)
    registration_code: str = Field(min_length=3, max_length=64)
    industry_sector: str = Field(min_length=2, max_length=100)
    city: str = Field(min_length=2, max_length=80)
    state: str = Field(min_length=2, max_length=80)
    address: str = Field(min_length=4, max_length=300)
    latitude: float = Field(ge=-90.0, le=90.0)
    longitude: float = Field(ge=-180.0, le=180.0)
    operating_hours: str = Field(default="08:00-20:00 Mon-Sat", max_length=100)
    emergency_dispatch_available: bool = True
    default_downtime_cost_per_hr: float = Field(default=1200.0, ge=0.0)
    currency: str = Field(default="USD", max_length=8)
    contact_phone: str = Field(min_length=5, max_length=40)


class FactorySummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    registration_code: str
    industry_sector: str
    city: str
    state: str
    latitude: float
    longitude: float
    operating_hours: str
    emergency_dispatch_available: bool
    default_downtime_cost_per_hr: float
    currency: str
    verification_status: str
    selected_plan: str = "STARTER"
    is_simulated: bool


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    factory_id: Optional[int]
    full_name: str
    email: str
    role: str
    is_active: bool
    created_at: datetime
    factory: Optional[FactorySummary] = None


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse
