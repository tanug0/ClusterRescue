"""Industrial inventory CRUD endpoints with strict visibility filtering, operational states, and field redaction."""

from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, record_audit_log
from app.database import get_db
from app.models.factory import Factory, User
from app.models.inventory import InventoryItem, InventorySpec
from app.schemas.inventory import (
    InventoryItemCreate,
    InventoryItemOut,
    InventoryItemUpdate,
    SpecAttributeOut,
)
from app.services.matching.normalizer import compute_spec_completeness, normalize_spec_value
from app.services.matching.taxonomy import canonicalize_category

router = APIRouter(prefix="/inventory", tags=["Inventory"])


def compute_operational_state(item: InventoryItem) -> str:
    """Derive explicit operational stock state from quantities, safety flag, and freshness."""
    if item.quantity_on_hand <= 0:
        return "UNAVAILABLE"
    if item.quantity_available <= 0 and item.quantity_reserved > 0:
        return "RESERVED"
    upd = item.updated_at if item.updated_at.tzinfo else item.updated_at.replace(tzinfo=timezone.utc)
    if datetime.now(timezone.utc) - upd > timedelta(days=30):
        return "STALE"
    if item.quantity_available <= 2 or item.is_critical_safety_stock:
        return "LOW_STOCK"
    return "AVAILABLE"


def _serialize_item(item: InventoryItem, viewer: User) -> InventoryItemOut:
    is_owner = viewer.factory_id == item.factory_id or viewer.role == "PLATFORM_ADMIN"
    return InventoryItemOut(
        id=item.id,
        factory_id=item.factory_id,
        factory_name=item.factory.name if item.factory else None,
        factory_city=item.factory.city if item.factory else None,
        sku=item.sku,
        part_name=item.part_name,
        category_code=item.category_code,
        manufacturer=item.manufacturer,
        manufacturer_part_no=item.manufacturer_part_no,
        condition=item.condition,
        quantity_on_hand=item.quantity_on_hand,
        quantity_reserved=item.quantity_reserved,
        quantity_available=item.quantity_available,
        unit_of_measure=item.unit_of_measure,
        unit_price_estimate=item.unit_price_estimate,
        currency=item.currency,
        visibility_tier=item.visibility_tier,
        is_critical_safety_stock=item.is_critical_safety_stock,
        handling_lead_time_mins=item.handling_lead_time_mins,
        warehouse_zone=item.warehouse_zone if is_owner else None,
        internal_notes=item.internal_notes if is_owner else None,
        spec_completeness_pct=item.spec_completeness_pct,
        operational_state=compute_operational_state(item),
        is_simulated=item.is_simulated,
        updated_at=item.updated_at,
        specs=[SpecAttributeOut.model_validate(s) for s in item.specs],
    )


@router.get("", response_model=list[InventoryItemOut])
def list_inventory(
    scope: str = Query(default="own", pattern="^(own|network|all)$"),
    category_code: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    include_simulated: bool = Query(default=True),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[InventoryItemOut]:
    """List inventory respecting factory ownership and visibility tiers."""
    stmt = (
        select(InventoryItem)
        .join(Factory, InventoryItem.factory_id == Factory.id)
        .options(joinedload(InventoryItem.specs), joinedload(InventoryItem.factory))
    )

    if scope == "own":
        if current_user.factory_id is None and current_user.role != "PLATFORM_ADMIN":
            return []
        if current_user.factory_id is not None:
            stmt = stmt.where(InventoryItem.factory_id == current_user.factory_id)
    elif scope == "network":
        stmt = stmt.where(
            InventoryItem.visibility_tier.in_(["CLUSTER_PARTNERS", "NETWORK_PUBLIC"]),
            Factory.verification_status.in_(["VERIFIED", "SIMULATED_DEMO"]),
        )
        if current_user.factory_id is not None:
            stmt = stmt.where(InventoryItem.factory_id != current_user.factory_id)
    else:  # all visible to this user
        if current_user.role != "PLATFORM_ADMIN":
            if current_user.factory_id is not None:
                stmt = stmt.where(
                    or_(
                        InventoryItem.factory_id == current_user.factory_id,
                        (
                            InventoryItem.visibility_tier.in_(["CLUSTER_PARTNERS", "NETWORK_PUBLIC"])
                            & Factory.verification_status.in_(["VERIFIED", "SIMULATED_DEMO"])
                        ),
                    )
                )
            else:
                stmt = stmt.where(
                    InventoryItem.visibility_tier.in_(["CLUSTER_PARTNERS", "NETWORK_PUBLIC"]),
                    Factory.verification_status.in_(["VERIFIED", "SIMULATED_DEMO"]),
                )

    if not include_simulated:
        stmt = stmt.where(InventoryItem.is_simulated.is_(False))

    if category_code:
        stmt = stmt.where(InventoryItem.category_code == canonicalize_category(category_code))

    if search:
        term = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                InventoryItem.part_name.ilike(term),
                InventoryItem.sku.ilike(term),
                InventoryItem.manufacturer.ilike(term),
                InventoryItem.manufacturer_part_no.ilike(term),
            )
        )

    items = db.scalars(stmt.order_by(InventoryItem.updated_at.desc())).unique().all()
    return [_serialize_item(item, current_user) for item in items]


@router.post("", response_model=InventoryItemOut, status_code=status.HTTP_201_CREATED)
def create_inventory_item(
    payload: InventoryItemCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> InventoryItemOut:
    """Create a new spare-part inventory item for the authenticated user's factory."""
    if current_user.factory_id is None:
        raise HTTPException(status_code=400, detail="User must belong to a factory to add inventory")

    factory = db.get(Factory, current_user.factory_id)
    if not factory:
        raise HTTPException(status_code=404, detail="Factory not found")

    canonical_cat = canonicalize_category(payload.category_code)
    existing_sku = db.scalar(
        select(InventoryItem).where(
            InventoryItem.factory_id == factory.id,
            InventoryItem.sku == payload.sku.strip(),
        )
    )
    if existing_sku:
        raise HTTPException(status_code=400, detail=f"SKU '{payload.sku}' already exists in your factory")

    item = InventoryItem(
        factory_id=factory.id,
        sku=payload.sku.strip(),
        part_name=payload.part_name.strip(),
        category_code=canonical_cat,
        manufacturer=payload.manufacturer.strip() if payload.manufacturer else None,
        manufacturer_part_no=payload.manufacturer_part_no.strip() if payload.manufacturer_part_no else None,
        condition=payload.condition,
        quantity_on_hand=payload.quantity_on_hand,
        quantity_reserved=payload.quantity_reserved,
        unit_of_measure=payload.unit_of_measure.strip().upper(),
        unit_price_estimate=payload.unit_price_estimate,
        currency=payload.currency.upper(),
        visibility_tier=payload.visibility_tier,
        is_critical_safety_stock=payload.is_critical_safety_stock,
        handling_lead_time_mins=payload.handling_lead_time_mins,
        warehouse_zone=payload.warehouse_zone,
        internal_notes=payload.internal_notes,
        is_simulated=factory.is_simulated,
    )
    db.add(item)
    db.flush()

    spec_keys: set[str] = set()
    for sp in payload.specs:
        nv, tv, cu, norm_ok = normalize_spec_value(sp.spec_key, sp.spec_value_raw, sp.unit_canonical)
        db.add(
            InventorySpec(
                item_id=item.id,
                spec_key=sp.spec_key.strip().lower(),
                spec_value_raw=sp.spec_value_raw.strip(),
                spec_value_num=nv,
                spec_value_text=tv,
                unit_canonical=cu,
                is_normalized=norm_ok,
            )
        )
        spec_keys.add(sp.spec_key.strip().lower())

    item.spec_completeness_pct = compute_spec_completeness(canonical_cat, spec_keys)
    record_audit_log(
        db,
        actor_user_id=current_user.id,
        factory_id=factory.id,
        action="INVENTORY_CREATED",
        entity_type="inventory_item",
        entity_id=str(item.id),
        details={"sku": item.sku, "category_code": canonical_cat},
    )
    db.commit()

    loaded = db.scalar(
        select(InventoryItem)
        .options(joinedload(InventoryItem.specs), joinedload(InventoryItem.factory))
        .where(InventoryItem.id == item.id)
    )
    return _serialize_item(loaded, current_user)


@router.patch("/{item_id}", response_model=InventoryItemOut)
def update_inventory_item(
    item_id: int,
    payload: InventoryItemUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> InventoryItemOut:
    """Update an inventory item belonging to the user's factory."""
    item = db.scalar(
        select(InventoryItem)
        .options(joinedload(InventoryItem.specs), joinedload(InventoryItem.factory))
        .where(InventoryItem.id == item_id)
    )
    if not item:
        raise HTTPException(status_code=404, detail="Inventory item not found")
    if current_user.role != "PLATFORM_ADMIN" and item.factory_id != current_user.factory_id:
        raise HTTPException(status_code=403, detail="Cannot modify another factory's inventory")

    data = payload.model_dump(exclude_unset=True)
    if "quantity_on_hand" in data and data["quantity_on_hand"] < item.quantity_reserved:
        raise HTTPException(
            status_code=409,
            detail=f"Cannot lower quantity_on_hand below reserved count ({item.quantity_reserved})",
        )

    specs_input = data.pop("specs", None)
    if "category_code" in data and data["category_code"]:
        data["category_code"] = canonicalize_category(data["category_code"])

    for k, v in data.items():
        setattr(item, k, v)

    if specs_input is not None:
        item.specs.clear()
        db.flush()
        spec_keys: set[str] = set()
        for sp in specs_input:
            key = sp["spec_key"].strip().lower()
            nv, tv, cu, norm_ok = normalize_spec_value(key, sp["spec_value_raw"], sp.get("unit_canonical"))
            item.specs.append(
                InventorySpec(
                    spec_key=key,
                    spec_value_raw=sp["spec_value_raw"].strip(),
                    spec_value_num=nv,
                    spec_value_text=tv,
                    unit_canonical=cu,
                    is_normalized=norm_ok,
                )
            )
            spec_keys.add(key)
        item.spec_completeness_pct = compute_spec_completeness(item.category_code, spec_keys)

    db.commit()
    db.refresh(item)
    return _serialize_item(item, current_user)


@router.delete("/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_inventory_item(
    item_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    """Delete an inventory item if it has no active reservations."""
    item = db.get(InventoryItem, item_id)
    if not item:
        raise HTTPException(status_code=404, detail="Inventory item not found")
    if current_user.role != "PLATFORM_ADMIN" and item.factory_id != current_user.factory_id:
        raise HTTPException(status_code=403, detail="Cannot delete another factory's inventory")
    if item.quantity_reserved > 0:
        raise HTTPException(
            status_code=409,
            detail="Cannot delete item with active reserved stock; cancel reservations first",
        )
    db.delete(item)
    db.commit()
