"""Factory and user ORM models."""

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Factory(Base):
    """Manufacturing MSME or industrial supplier facility."""

    __tablename__ = "factories"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    registration_code: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    industry_sector: Mapped[str] = mapped_column(String(100), nullable=False)
    city: Mapped[str] = mapped_column(String(80), nullable=False)
    state: Mapped[str] = mapped_column(String(80), nullable=False)
    address: Mapped[str] = mapped_column(Text, nullable=False)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    operating_hours: Mapped[str] = mapped_column(String(100), default="08:00-20:00 Mon-Sat", nullable=False)
    emergency_dispatch_available: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    default_downtime_cost_per_hr: Mapped[float] = mapped_column(Float, default=1200.0, nullable=False)
    currency: Mapped[str] = mapped_column(String(8), default="USD", nullable=False)
    contact_name: Mapped[str] = mapped_column(String(120), nullable=False)
    contact_phone: Mapped[str] = mapped_column(String(40), nullable=False)
    contact_email: Mapped[str] = mapped_column(String(160), nullable=False)
    verification_status: Mapped[str] = mapped_column(
        String(32), default="UNVERIFIED", nullable=False, index=True
    )  # UNVERIFIED | VERIFICATION_PENDING | VERIFIED | SUSPENDED | SIMULATED_DEMO
    selected_plan: Mapped[str] = mapped_column(String(32), default="STARTER", nullable=False)
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    users: Mapped[list["User"]] = relationship("User", back_populates="factory", cascade="all, delete-orphan")
    inventory_items: Mapped[list["InventoryItem"]] = relationship(
        "InventoryItem", back_populates="factory", cascade="all, delete-orphan"
    )
    breakdown_requests: Mapped[list["BreakdownRequest"]] = relationship(
        "BreakdownRequest", back_populates="factory", cascade="all, delete-orphan"
    )


class User(Base):
    """Authenticated user account scoped to a factory (or platform admin)."""

    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    factory_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("factories.id", ondelete="CASCADE"), nullable=True, index=True
    )
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(160), unique=True, nullable=False, index=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(
        String(40), default="FACTORY_OPERATOR", nullable=False
    )  # FACTORY_OPERATOR | MAINTENANCE_ENGINEER | SUPPLIER_MANAGER | PLATFORM_ADMIN
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    factory: Mapped[Optional["Factory"]] = relationship("Factory", back_populates="users")
