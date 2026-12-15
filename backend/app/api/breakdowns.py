"""Breakdown and spare-part request management endpoints."""

from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, record_audit_log
from app.database import get_db
from app.models.breakdown import BreakdownRequest, BreakdownRequiredSpec
from app.models.factory import Factory, User
from app.schemas.breakdown import (
    BreakdownCreate,
    BreakdownOut,
    BreakdownUpdate,
    ParseHintRequest,
    ParseHintResponse,
    RequiredSpecOut,
)
from app.services.matching.assistant import parse_part_hint
from app.services.matching.normalizer import normalize_spec_value
from app.services.matching.taxonomy import canonicalize_category

router = APIRouter(prefix="/breakdowns", tags=["Breakdowns"])


def _serialize_breakdown(brk: BreakdownRequest) -> BreakdownOut:
    return BreakdownOut(
        id=brk.id,
        factory_id=brk.factory_id,
        factory_name=brk.factory.name if brk.factory else None,
        request_code=brk.request_code,
        machine_name=brk.machine_name,
        machine_model=brk.machine_model,
        production_line=brk.production_line,
        part_name_requested=brk.part_name_requested,
        category_code=brk.category_code,
        manufacturer_part_no_preferred=brk.manufacturer_part_no_preferred,
        quantity_needed=brk.quantity_needed,
        urgency=brk.urgency,
        downtime_cost_per_hr=brk.downtime_cost_per_hr,
        currency=brk.currency,
        max_search_radius_km=brk.max_search_radius_km,
        allow_alternatives=brk.allow_alternatives,
        status=brk.status,
        notes=brk.notes,
        breakdown_started_at=brk.breakdown_started_at,
        recovered_at=brk.recovered_at,
        created_at=brk.created_at,
        required_specs=[RequiredSpecOut.model_validate(s) for s in brk.required_specs],
    )


@router.post("/parse-hint", response_model=ParseHintResponse)
def parse_part_description_hint(
    payload: ParseHintRequest,
    current_user: User = Depends(get_current_user),
) -> ParseHintResponse:
    """Optional deterministic text-to-spec helper (requires human verification)."""
    return parse_part_hint(payload.raw_text)


@router.get("", response_model=list[BreakdownOut])
def list_breakdowns(
    status_filter: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[BreakdownOut]:
    """List breakdown requests for the user's factory (or all for platform admin)."""
    stmt = (
        select(BreakdownRequest)
        .options(joinedload(BreakdownRequest.required_specs), joinedload(BreakdownRequest.factory))
        .order_by(BreakdownRequest.created_at.desc())
    )
    if current_user.role != "PLATFORM_ADMIN":
        stmt = stmt.where(BreakdownRequest.factory_id == current_user.factory_id)
    if status_filter:
        stmt = stmt.where(BreakdownRequest.status == status_filter)
    rows = db.scalars(stmt).unique().all()
    return [_serialize_breakdown(b) for b in rows]


@router.post("", response_model=BreakdownOut, status_code=status.HTTP_201_CREATED)
def create_breakdown(
    payload: BreakdownCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BreakdownOut:
    """Create a new machine breakdown and spare-part request."""
    if current_user.factory_id is None:
        raise HTTPException(status_code=400, detail="User must belong to a factory to report a breakdown")

    factory = db.get(Factory, current_user.factory_id)
    if not factory:
        raise HTTPException(status_code=404, detail="Factory not found")

    now = datetime.now(timezone.utc)
    count_existing = len(db.scalars(select(BreakdownRequest.id)).all()) + 1
    req_code = f"BRK-{now.year}-{count_existing + 100:04d}"

    brk = BreakdownRequest(
        factory_id=factory.id,
        reported_by=current_user.id,
        request_code=req_code,
        machine_name=payload.machine_name.strip(),
        machine_model=payload.machine_model.strip() if payload.machine_model else None,
        production_line=payload.production_line.strip() if payload.production_line else None,
        part_name_requested=payload.part_name_requested.strip(),
        category_code=canonicalize_category(payload.category_code),
        manufacturer_part_no_preferred=(
            payload.manufacturer_part_no_preferred.strip()
            if payload.manufacturer_part_no_preferred
            else None
        ),
        quantity_needed=payload.quantity_needed,
        urgency=payload.urgency,
        downtime_cost_per_hr=payload.downtime_cost_per_hr,
        currency=payload.currency.upper(),
        max_search_radius_km=payload.max_search_radius_km,
        allow_alternatives=payload.allow_alternatives,
        status="OPEN",
        notes=payload.notes,
        breakdown_started_at=now,
    )
    db.add(brk)
    db.flush()

    for sp in payload.required_specs:
        key = sp.spec_key.strip().lower()
        nv, tv, cu, _ = normalize_spec_value(key, sp.spec_value_raw, sp.unit_canonical)
        db.add(
            BreakdownRequiredSpec(
                breakdown_id=brk.id,
                spec_key=key,
                spec_value_num=nv,
                spec_value_text=tv,
                unit_canonical=cu,
                tolerance_pct=sp.tolerance_pct,
                is_mandatory=sp.is_mandatory,
            )
        )

    record_audit_log(
        db,
        actor_user_id=current_user.id,
        factory_id=factory.id,
        action="BREAKDOWN_REPORTED",
        entity_type="breakdown_request",
        entity_id=str(brk.id),
        details={"request_code": req_code, "urgency": payload.urgency},
    )
    db.commit()

    loaded = db.scalar(
        select(BreakdownRequest)
        .options(joinedload(BreakdownRequest.required_specs), joinedload(BreakdownRequest.factory))
        .where(BreakdownRequest.id == brk.id)
    )
    return _serialize_breakdown(loaded)


@router.get("/{breakdown_id}", response_model=BreakdownOut)
def get_breakdown(
    breakdown_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BreakdownOut:
    """Retrieve a breakdown request."""
    brk = db.scalar(
        select(BreakdownRequest)
        .options(joinedload(BreakdownRequest.required_specs), joinedload(BreakdownRequest.factory))
        .where(BreakdownRequest.id == breakdown_id)
    )
    if not brk:
        raise HTTPException(status_code=404, detail="Breakdown request not found")
    if current_user.role != "PLATFORM_ADMIN" and brk.factory_id != current_user.factory_id:
        raise HTTPException(status_code=403, detail="Access denied")
    return _serialize_breakdown(brk)


@router.patch("/{breakdown_id}", response_model=BreakdownOut)
def update_breakdown(
    breakdown_id: int,
    payload: BreakdownUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BreakdownOut:
    """Update breakdown parameters or specs."""
    brk = db.scalar(
        select(BreakdownRequest)
        .options(joinedload(BreakdownRequest.required_specs), joinedload(BreakdownRequest.factory))
        .where(BreakdownRequest.id == breakdown_id)
    )
    if not brk:
        raise HTTPException(status_code=404, detail="Breakdown request not found")
    if current_user.role != "PLATFORM_ADMIN" and brk.factory_id != current_user.factory_id:
        raise HTTPException(status_code=403, detail="Access denied")

    data = payload.model_dump(exclude_unset=True)
    specs_in = data.pop("required_specs", None)
    for k, v in data.items():
        setattr(brk, k, v)
    if data.get("status") == "RECOVERED" and brk.recovered_at is None:
        brk.recovered_at = datetime.now(timezone.utc)

    if specs_in is not None:
        brk.required_specs.clear()
        db.flush()
        for sp in specs_in:
            key = sp["spec_key"].strip().lower()
            nv, tv, cu, _ = normalize_spec_value(key, sp["spec_value_raw"], sp.get("unit_canonical"))
            brk.required_specs.append(
                BreakdownRequiredSpec(
                    spec_key=key,
                    spec_value_num=nv,
                    spec_value_text=tv,
                    unit_canonical=cu,
                    tolerance_pct=sp.get("tolerance_pct"),
                    is_mandatory=sp.get("is_mandatory", True),
                )
            )

    db.commit()
    db.refresh(brk)
    return _serialize_breakdown(brk)
