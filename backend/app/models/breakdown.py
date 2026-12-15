"""Breakdown request and Explainable Match Intelligence Report ORM models."""

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class BreakdownRequest(Base):
    """Machine breakdown event and spare-part requirement record."""

    __tablename__ = "breakdown_requests"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    factory_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("factories.id", ondelete="CASCADE"), nullable=False, index=True
    )
    reported_by: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    request_code: Mapped[str] = mapped_column(String(40), unique=True, nullable=False, index=True)
    machine_name: Mapped[str] = mapped_column(String(160), nullable=False)
    machine_model: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    production_line: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    part_name_requested: Mapped[str] = mapped_column(String(200), nullable=False)
    category_code: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    manufacturer_part_no_preferred: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    quantity_needed: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    urgency: Mapped[str] = mapped_column(
        String(32), default="CRITICAL_LINE_DOWN", nullable=False
    )  # CRITICAL_LINE_DOWN | HIGH_DEGRADED | PLANNED_MAINTENANCE
    downtime_cost_per_hr: Mapped[float] = mapped_column(Float, default=1200.0, nullable=False)
    currency: Mapped[str] = mapped_column(String(8), default="USD", nullable=False)
    max_search_radius_km: Mapped[float] = mapped_column(Float, default=60.0, nullable=False)
    allow_alternatives: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    status: Mapped[str] = mapped_column(
        String(32), default="OPEN", nullable=False, index=True
    )  # OPEN | MATCHING | SOURCING_IN_PROGRESS | PART_RESERVED | IN_TRANSIT | RECOVERED | CANCELLED
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    breakdown_started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    recovered_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    factory: Mapped["Factory"] = relationship("Factory", back_populates="breakdown_requests")
    required_specs: Mapped[list["BreakdownRequiredSpec"]] = relationship(
        "BreakdownRequiredSpec", back_populates="breakdown", cascade="all, delete-orphan"
    )
    match_reports: Mapped[list["MatchReport"]] = relationship(
        "MatchReport", back_populates="breakdown", cascade="all, delete-orphan"
    )


class BreakdownRequiredSpec(Base):
    """Technical constraint attached to a breakdown spare-part request."""

    __tablename__ = "breakdown_required_specs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    breakdown_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("breakdown_requests.id", ondelete="CASCADE"), nullable=False, index=True
    )
    spec_key: Mapped[str] = mapped_column(String(64), nullable=False)
    spec_value_num: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    spec_value_text: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    unit_canonical: Mapped[Optional[str]] = mapped_column(String(24), nullable=True)
    tolerance_pct: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    is_mandatory: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    breakdown: Mapped["BreakdownRequest"] = relationship("BreakdownRequest", back_populates="required_specs")


class MatchReport(Base):
    """Persisted deterministic Explainable Match Intelligence Report."""

    __tablename__ = "match_reports"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    breakdown_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("breakdown_requests.id", ondelete="CASCADE"), nullable=False, index=True
    )
    inventory_item_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("inventory_items.id", ondelete="CASCADE"), nullable=False, index=True
    )
    supplier_factory_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("factories.id", ondelete="CASCADE"), nullable=False
    )
    match_tier: Mapped[str] = mapped_column(
        String(32), nullable=False, index=True
    )  # EXACT_MATCH | POTENTIAL_ALTERNATIVE | INCOMPATIBLE
    compatibility_score: Mapped[float] = mapped_column(Float, nullable=False)
    recovery_score: Mapped[float] = mapped_column(Float, nullable=False)
    distance_km: Mapped[float] = mapped_column(Float, nullable=False)
    estimated_transit_mins: Mapped[int] = mapped_column(Integer, nullable=False)
    estimated_total_recovery_mins: Mapped[int] = mapped_column(Integer, nullable=False)
    estimated_downtime_saved: Mapped[float] = mapped_column(Float, nullable=False)
    requires_engineering_signoff: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    report_json: Mapped[str] = mapped_column(Text, nullable=False)
    generated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    breakdown: Mapped["BreakdownRequest"] = relationship("BreakdownRequest", back_populates="match_reports")
