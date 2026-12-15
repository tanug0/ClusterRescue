"""Factory directory and profile management endpoints."""

from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, record_audit_log
from app.database import get_db
from app.models.factory import Factory, User
from app.models.inventory import InventoryItem
from app.schemas.factory import FactoryOut, FactoryUpdate

router = APIRouter(prefix="/factories", tags=["Factories"])


class PlanSelectionBody(BaseModel):
    selected_plan: Literal["STARTER", "GROWTH", "ENTERPRISE"]


def _serialize_factory(factory: Factory, db: Session) -> FactoryOut:
    visible_items = db.scalars(
        select(InventoryItem).where(
            InventoryItem.factory_id == factory.id,
            InventoryItem.visibility_tier.in_(["CLUSTER_PARTNERS", "NETWORK_PUBLIC"]),
        )
    ).all()
    total_units = sum(max(0, item.quantity_on_hand - item.quantity_reserved) for item in visible_items)
    out = FactoryOut.model_validate(factory)
    out.public_inventory_count = len(visible_items)
    out.total_available_units = total_units
    return out


@router.get("", response_model=list[FactoryOut])
def list_factories(
    sector: Optional[str] = Query(default=None),
    include_simulated: bool = Query(default=True),
    verification_status: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[FactoryOut]:
    """List factories in the network with optional simulated/sector filters."""
    stmt = select(Factory).order_by(Factory.is_simulated.asc(), Factory.name.asc())
    if not include_simulated:
        stmt = stmt.where(Factory.is_simulated.is_(False))
    if sector:
        stmt = stmt.where(Factory.industry_sector.ilike(f"%{sector}%"))
    if verification_status:
        stmt = stmt.where(Factory.verification_status == verification_status)

    factories = db.scalars(stmt).all()
    return [_serialize_factory(f, db) for f in factories]


@router.get("/{factory_id}", response_model=FactoryOut)
def get_factory(
    factory_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FactoryOut:
    """Fetch a single factory profile."""
    factory = db.get(Factory, factory_id)
    if not factory:
        raise HTTPException(status_code=404, detail="Factory not found")
    return _serialize_factory(factory, db)


@router.patch("/{factory_id}", response_model=FactoryOut)
def update_factory(
    factory_id: int,
    payload: FactoryUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FactoryOut:
    """Update own factory profile (or any factory for platform admin)."""
    if current_user.role != "PLATFORM_ADMIN" and current_user.factory_id != factory_id:
        raise HTTPException(status_code=403, detail="Cannot edit another factory's profile")

    factory = db.get(Factory, factory_id)
    if not factory:
        raise HTTPException(status_code=404, detail="Factory not found")

    update_data = payload.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(factory, field, value)

    record_audit_log(
        db,
        actor_user_id=current_user.id,
        factory_id=factory.id,
        action="FACTORY_PROFILE_UPDATED",
        entity_type="factory",
        entity_id=str(factory.id),
        details={"updated_fields": list(update_data.keys())},
    )
    db.commit()
    db.refresh(factory)
    return _serialize_factory(factory, db)


@router.post("/{factory_id}/request-verification", response_model=FactoryOut)
def request_factory_verification(
    factory_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FactoryOut:
    """Submit a non-simulated factory for platform verification review."""
    if current_user.role != "PLATFORM_ADMIN" and current_user.factory_id != factory_id:
        raise HTTPException(status_code=403, detail="Cannot submit verification for another factory")

    factory = db.get(Factory, factory_id)
    if not factory:
        raise HTTPException(status_code=404, detail="Factory not found")
    if factory.is_simulated:
        raise HTTPException(
            status_code=409,
            detail="Simulated demo factories cannot be marked as genuinely verified",
        )
    if factory.verification_status == "VERIFIED":
        return _serialize_factory(factory, db)

    prev = factory.verification_status
    factory.verification_status = "VERIFICATION_PENDING"
    record_audit_log(
        db,
        actor_user_id=current_user.id,
        factory_id=factory.id,
        action="FACTORY_VERIFICATION_REQUESTED",
        entity_type="factory",
        entity_id=str(factory.id),
        details={"from": prev, "to": "VERIFICATION_PENDING"},
    )
    db.commit()
    db.refresh(factory)
    return _serialize_factory(factory, db)


@router.post("/{factory_id}/plan", response_model=FactoryOut)
def select_illustrative_plan(
    factory_id: int,
    payload: PlanSelectionBody,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FactoryOut:
    """Demonstrate proposed subscription plan selection (no real billing)."""
    if current_user.role != "PLATFORM_ADMIN" and current_user.factory_id != factory_id:
        raise HTTPException(status_code=403, detail="Cannot change another factory's plan")

    factory = db.get(Factory, factory_id)
    if not factory:
        raise HTTPException(status_code=404, detail="Factory not found")

    factory.selected_plan = payload.selected_plan
    record_audit_log(
        db,
        actor_user_id=current_user.id,
        factory_id=factory.id,
        action="ILLUSTRATIVE_PLAN_SELECTED",
        entity_type="factory",
        entity_id=str(factory.id),
        details={"selected_plan": payload.selected_plan},
    )
    db.commit()
    db.refresh(factory)
    return _serialize_factory(factory, db)
