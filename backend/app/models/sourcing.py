"""Sourcing request, supplier confirmation, engineering sign-off, and timeline ORM models."""

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class SourcingRequest(Base):
    """Tracks a spare-part sourcing transaction from request through physical recovery."""

    __tablename__ = "sourcing_requests"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    breakdown_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("breakdown_requests.id", ondelete="CASCADE"), nullable=False, index=True
    )
    requester_factory_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("factories.id", ondelete="CASCADE"), nullable=False, index=True
    )
    supplier_factory_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("factories.id", ondelete="CASCADE"), nullable=False, index=True
    )
    inventory_item_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("inventory_items.id", ondelete="CASCADE"), nullable=False, index=True
    )
    match_report_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("match_reports.id", ondelete="SET NULL"), nullable=True
    )
    rfq_group_code: Mapped[Optional[str]] = mapped_column(String(48), nullable=True, index=True)
    urgency: Mapped[str] = mapped_column(String(32), default="CRITICAL_LINE_DOWN", nullable=False)
    quantity_requested: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    status: Mapped[str] = mapped_column(
        String(32), default="RFQ_CREATED", nullable=False, index=True
    )  # RFQ_CREATED | REQUESTED | SUPPLIER_RESPONDED | QUOTATION_SELECTED | SUPPLIER_CONFIRMED | ENGINEERING_APPROVED | RESERVED | DISPATCHED | RECEIVED | REJECTED | DECLINED | EXPIRED | CANCELLED
    requires_engineering_signoff: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    hold_expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    pickup_or_courier: Mapped[str] = mapped_column(String(32), default="EMERGENCY_PICKUP", nullable=False)
    agreed_unit_price: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    confirmations: Mapped[list["SupplierConfirmation"]] = relationship(
        "SupplierConfirmation", back_populates="sourcing_request", cascade="all, delete-orphan"
    )
    quotations: Mapped[list["SupplierQuotation"]] = relationship(
        "SupplierQuotation", back_populates="sourcing_request", cascade="all, delete-orphan"
    )
    signoffs: Mapped[list["EngineeringSignoff"]] = relationship(
        "EngineeringSignoff", back_populates="sourcing_request", cascade="all, delete-orphan"
    )
    events: Mapped[list["SourcingEvent"]] = relationship(
        "SourcingEvent", back_populates="sourcing_request", cascade="all, delete-orphan"
    )


class SupplierQuotation(Base):
    """Formal supplier commercial quotation in response to an RFQ."""

    __tablename__ = "supplier_quotations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    sourcing_request_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("sourcing_requests.id", ondelete="CASCADE"), nullable=False, index=True
    )
    supplier_user_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    confirmed_quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    unit_price: Mapped[float] = mapped_column(Float, nullable=False)
    total_price: Mapped[float] = mapped_column(Float, nullable=False)
    currency: Mapped[str] = mapped_column(String(8), default="USD", nullable=False)
    estimated_dispatch_mins: Mapped[int] = mapped_column(Integer, default=30, nullable=False)
    valid_until: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(
        String(24), default="SUBMITTED", nullable=False
    )  # SUBMITTED | SELECTED | REJECTED | EXPIRED
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    sourcing_request: Mapped["SourcingRequest"] = relationship("SourcingRequest", back_populates="quotations")


class SupplierConfirmation(Base):
    """Explicit supplier verification of stock, condition, and dispatch readiness."""

    __tablename__ = "supplier_confirmations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    sourcing_request_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("sourcing_requests.id", ondelete="CASCADE"), nullable=False, index=True
    )
    confirmed_by: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    physical_stock_verified: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    confirmed_quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    confirmed_condition: Mapped[str] = mapped_column(String(32), nullable=False)
    ready_for_dispatch_mins: Mapped[int] = mapped_column(Integer, default=20, nullable=False)
    hold_valid_until: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    supplier_remarks: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    decision: Mapped[str] = mapped_column(String(24), nullable=False)  # CONFIRMED | PARTIAL | DECLINED
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    sourcing_request: Mapped["SourcingRequest"] = relationship("SourcingRequest", back_populates="confirmations")


class EngineeringSignoff(Base):
    """Mandatory verification sign-off when compatibility requires engineering review."""

    __tablename__ = "engineering_signoffs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    sourcing_request_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("sourcing_requests.id", ondelete="CASCADE"), nullable=False, index=True
    )
    engineer_user_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    decision: Mapped[str] = mapped_column(String(24), nullable=False)  # APPROVED | REJECTED
    checklist_verified_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    justification_notes: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    sourcing_request: Mapped["SourcingRequest"] = relationship("SourcingRequest", back_populates="signoffs")


class SourcingEvent(Base):
    """Immutable audit timeline entry for sourcing status changes."""

    __tablename__ = "sourcing_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    sourcing_request_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("sourcing_requests.id", ondelete="CASCADE"), nullable=False, index=True
    )
    actor_user_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    from_status: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    to_status: Mapped[str] = mapped_column(String(32), nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    sourcing_request: Mapped["SourcingRequest"] = relationship("SourcingRequest", back_populates="events")
