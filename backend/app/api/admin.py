"""Platform administration, factory verification, category schemas, and audit logs."""

import json
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, record_audit_log, require_roles
from app.database import get_db
from app.models.admin import AuditLog, CategorySpecSchema
from app.models.factory import Factory, User
from app.models.inventory import InventoryItem, UploadBatch
from app.schemas.admin import AdminOverviewOut, AuditLogOut, CategorySchemaOut
from app.seed.seed_data import seed_database

router = APIRouter(prefix="/admin", tags=["Administration"])


class VerifyFactoryBody(BaseModel):
    verification_status: Literal["UNVERIFIED", "VERIFICATION_PENDING", "VERIFIED", "SUSPENDED", "SIMULATED_DEMO"]


@router.get("/schemas", response_model=list[CategorySchemaOut])
def list_category_schemas(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[CategorySchemaOut]:
    """Return canonical category specification schemas (accessible to all authenticated users)."""
    rows = db.scalars(select(CategorySpecSchema).order_by(CategorySpecSchema.category_code.asc())).all()
    return [
        CategorySchemaOut(
            id=r.id,
            category_code=r.category_code,
            display_name=r.display_name,
            required_specs=json.loads(r.required_specs_json),
            optional_specs=json.loads(r.optional_specs_json),
            tolerance_rules=json.loads(r.tolerance_rules_json),
        )
        for r in rows
    ]


@router.get("/overview", response_model=AdminOverviewOut)
def get_admin_overview(
    current_user: User = Depends(require_roles("PLATFORM_ADMIN")),
    db: Session = Depends(get_db),
) -> AdminOverviewOut:
    """Platform-wide governance overview for administrators."""
    factories = db.scalars(select(Factory)).all()
    items_count = len(db.scalars(select(InventoryItem.id)).all())
    batches_count = len(db.scalars(select(UploadBatch.id)).all())
    schemas = list_category_schemas(current_user=current_user, db=db)
    logs = db.scalars(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(30)).all()

    return AdminOverviewOut(
        total_factories=len(factories),
        verified_factories=sum(1 for f in factories if f.verification_status == "VERIFIED"),
        pending_factories=sum(
            1 for f in factories if f.verification_status in ("UNVERIFIED", "VERIFICATION_PENDING", "PENDING")
        ),
        simulated_factories=sum(1 for f in factories if f.is_simulated),
        total_inventory_items=items_count,
        total_upload_batches=batches_count,
        category_schemas=schemas,
        recent_audit_logs=[AuditLogOut.model_validate(l) for l in logs],
    )


@router.patch("/factories/{factory_id}/verify")
def set_factory_verification(
    factory_id: int,
    payload: VerifyFactoryBody,
    current_user: User = Depends(require_roles("PLATFORM_ADMIN")),
    db: Session = Depends(get_db),
) -> dict:
    """Approve or suspend a factory's network participation."""
    factory = db.get(Factory, factory_id)
    if not factory:
        raise HTTPException(status_code=404, detail="Factory not found")
    if factory.is_simulated and payload.verification_status == "VERIFIED":
        raise HTTPException(
            status_code=409,
            detail="Simulated factories must remain labeled SIMULATED_DEMO and cannot be marked VERIFIED",
        )

    prev = factory.verification_status
    factory.verification_status = payload.verification_status
    record_audit_log(
        db,
        actor_user_id=current_user.id,
        factory_id=factory.id,
        action="FACTORY_VERIFICATION_CHANGED",
        entity_type="factory",
        entity_id=str(factory.id),
        details={"from": prev, "to": payload.verification_status},
    )
    db.commit()
    return {"factory_id": factory.id, "verification_status": factory.verification_status}


@router.post("/seed/reset")
def reset_simulated_seed(
    current_user: User = Depends(require_roles("PLATFORM_ADMIN")),
    db: Session = Depends(get_db),
) -> dict:
    """Admin-only reset of simulated benchmark factories & demo scenarios."""
    res = seed_database(db, force=True)
    return {"status": "reset_complete", **res}
