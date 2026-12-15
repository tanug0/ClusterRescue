"""Export all ORM models so Base.metadata discovers every table."""

from app.models.admin import AuditLog, CategorySpecSchema
from app.models.breakdown import BreakdownRequest, BreakdownRequiredSpec, MatchReport
from app.models.factory import Factory, User
from app.models.inventory import InventoryItem, InventorySpec, UploadBatch, UploadRowIssue
from app.models.sourcing import (
    EngineeringSignoff,
    SourcingEvent,
    SourcingRequest,
    SupplierConfirmation,
    SupplierQuotation,
)

__all__ = [
    "AuditLog",
    "BreakdownRequest",
    "BreakdownRequiredSpec",
    "CategorySpecSchema",
    "EngineeringSignoff",
    "Factory",
    "InventoryItem",
    "InventorySpec",
    "MatchReport",
    "SourcingEvent",
    "SourcingRequest",
    "SupplierConfirmation",
    "SupplierQuotation",
    "UploadBatch",
    "UploadRowIssue",
    "User",
]
