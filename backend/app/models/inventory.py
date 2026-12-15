"""Inventory, technical specifications, and Pandas upload batch ORM models."""

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class UploadBatch(Base):
    """Tracks CSV/XLSX ingestion batches from staging through commit."""

    __tablename__ = "upload_batches"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    factory_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("factories.id", ondelete="CASCADE"), nullable=False, index=True
    )
    uploaded_by: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    file_type: Mapped[str] = mapped_column(String(16), nullable=False)  # CSV | XLSX
    status: Mapped[str] = mapped_column(
        String(32), default="STAGED", nullable=False
    )  # STAGED | VALIDATED | COMMITTED | REJECTED
    total_rows: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    valid_rows: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    cleaned_rows: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    error_rows: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    column_mapping_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    staged_rows_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    committed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    issues: Mapped[list["UploadRowIssue"]] = relationship(
        "UploadRowIssue", back_populates="batch", cascade="all, delete-orphan"
    )


class UploadRowIssue(Base):
    """Row-level cleaning transformation, warning, or validation error."""

    __tablename__ = "upload_row_issues"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    batch_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("upload_batches.id", ondelete="CASCADE"), nullable=False, index=True
    )
    row_number: Mapped[int] = mapped_column(Integer, nullable=False)
    severity: Mapped[str] = mapped_column(String(24), nullable=False)  # INFO_CLEANED | WARNING | ERROR
    field_name: Mapped[str] = mapped_column(String(64), nullable=False)
    original_value: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    cleaned_value: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    message: Mapped[str] = mapped_column(Text, nullable=False)

    batch: Mapped["UploadBatch"] = relationship("UploadBatch", back_populates="issues")


class InventoryItem(Base):
    """Factory spare-part inventory record with visibility and reservation protection."""

    __tablename__ = "inventory_items"
    __table_args__ = (
        CheckConstraint("quantity_on_hand >= 0", name="ck_inventory_qty_on_hand_nonneg"),
        CheckConstraint("quantity_reserved >= 0", name="ck_inventory_qty_reserved_nonneg"),
        CheckConstraint("quantity_reserved <= quantity_on_hand", name="ck_inventory_reserved_lte_on_hand"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    factory_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("factories.id", ondelete="CASCADE"), nullable=False, index=True
    )
    upload_batch_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("upload_batches.id", ondelete="SET NULL"), nullable=True
    )
    sku: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    part_name: Mapped[str] = mapped_column(String(200), nullable=False)
    category_code: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    manufacturer: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    manufacturer_part_no: Mapped[Optional[str]] = mapped_column(String(120), nullable=True, index=True)
    condition: Mapped[str] = mapped_column(
        String(32), default="NEW", nullable=False
    )  # NEW | REFURBISHED_TESTED | USED_SERVICEABLE
    quantity_on_hand: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    quantity_reserved: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    unit_of_measure: Mapped[str] = mapped_column(String(24), default="EA", nullable=False)
    unit_price_estimate: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    currency: Mapped[str] = mapped_column(String(8), default="USD", nullable=False)
    visibility_tier: Mapped[str] = mapped_column(
        String(32), default="CLUSTER_PARTNERS", nullable=False, index=True
    )  # PRIVATE_INTERNAL | CLUSTER_PARTNERS | NETWORK_PUBLIC
    is_critical_safety_stock: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    handling_lead_time_mins: Mapped[int] = mapped_column(Integer, default=30, nullable=False)
    warehouse_zone: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    internal_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    spec_completeness_pct: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    factory: Mapped["Factory"] = relationship("Factory", back_populates="inventory_items")
    specs: Mapped[list["InventorySpec"]] = relationship(
        "InventorySpec", back_populates="item", cascade="all, delete-orphan"
    )

    @property
    def quantity_available(self) -> int:
        return max(0, self.quantity_on_hand - self.quantity_reserved)


class InventorySpec(Base):
    """Normalized technical specification attribute for deterministic matching."""

    __tablename__ = "inventory_specs"
    __table_args__ = (
        Index("ix_inv_specs_key_num", "spec_key", "spec_value_num"),
        Index("ix_inv_specs_item_key", "item_id", "spec_key"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    item_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("inventory_items.id", ondelete="CASCADE"), nullable=False, index=True
    )
    spec_key: Mapped[str] = mapped_column(String(64), nullable=False)
    spec_value_raw: Mapped[str] = mapped_column(String(160), nullable=False)
    spec_value_num: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    spec_value_text: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    unit_canonical: Mapped[Optional[str]] = mapped_column(String(24), nullable=True)
    is_normalized: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    item: Mapped["InventoryItem"] = relationship("InventoryItem", back_populates="specs")
