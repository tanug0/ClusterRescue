"""Sourcing, RFQ batching, supplier quotations, confirmation, and reservation endpoints."""

from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import or_, select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user
from app.database import get_db
from app.models.breakdown import BreakdownRequest, MatchReport
from app.models.factory import Factory, User
from app.models.inventory import InventoryItem
from app.models.sourcing import SourcingRequest
from app.schemas.sourcing import (
    BatchRfqCreateRequest,
    EngineeringSignoffOut,
    EngineeringSignoffRequest,
    SourcingCreateRequest,
    SourcingEventOut,
    SourcingRequestOut,
    SubmitQuotationRequest,
    SupplierConfirmationOut,
    SupplierConfirmationRequest,
    SupplierQuotationOut,
)
from app.services.sourcing_service import (
    cancel_sourcing_request,
    create_batch_rfqs,
    create_sourcing_request,
    dispatch_sourcing_request,
    expire_stale_holds,
    get_sourcing_with_relations,
    receive_and_recover,
    reserve_stock_atomically,
    select_supplier_quotation,
    submit_engineering_signoff,
    submit_supplier_quotation,
    supplier_confirm_request,
)

router = APIRouter(tags=["Sourcing, RFQs & Confirmations"])


def _serialize_sourcing(db: Session, req: SourcingRequest) -> SourcingRequestOut:
    brk = db.get(BreakdownRequest, req.breakdown_id)
    req_f = db.get(Factory, req.requester_factory_id)
    sup_f = db.get(Factory, req.supplier_factory_id)
    item = db.get(InventoryItem, req.inventory_item_id)
    rep = db.get(MatchReport, req.match_report_id) if req.match_report_id else None
    has_approval = any(s.decision == "APPROVED" for s in req.signoffs)

    return SourcingRequestOut(
        id=req.id,
        breakdown_id=req.breakdown_id,
        breakdown_code=brk.request_code if brk else None,
        machine_name=brk.machine_name if brk else None,
        part_name=item.part_name if item else (brk.part_name_requested if brk else None),
        requester_factory_id=req.requester_factory_id,
        requester_factory_name=req_f.name if req_f else None,
        supplier_factory_id=req.supplier_factory_id,
        supplier_factory_name=sup_f.name if sup_f else None,
        supplier_verification_status=sup_f.verification_status if sup_f else "UNVERIFIED",
        supplier_is_simulated=sup_f.is_simulated if sup_f else False,
        inventory_item_id=req.inventory_item_id,
        part_sku=item.sku if item else None,
        match_report_id=req.match_report_id,
        match_tier=rep.match_tier if rep else None,
        compatibility_score=rep.compatibility_score if rep else None,
        rfq_group_code=req.rfq_group_code,
        urgency=req.urgency,
        quantity_requested=req.quantity_requested,
        status=req.status,
        requires_engineering_signoff=req.requires_engineering_signoff,
        has_engineering_approval=has_approval,
        hold_expires_at=req.hold_expires_at,
        pickup_or_courier=req.pickup_or_courier,
        agreed_unit_price=req.agreed_unit_price,
        notes=req.notes,
        created_at=req.created_at,
        updated_at=req.updated_at,
        quotations=[SupplierQuotationOut.model_validate(q) for q in sorted(req.quotations, key=lambda x: x.created_at, reverse=True)],
        confirmations=[SupplierConfirmationOut.model_validate(c) for c in req.confirmations],
        signoffs=[EngineeringSignoffOut.model_validate(s) for s in req.signoffs],
        events=[SourcingEventOut.model_validate(e) for e in sorted(req.events, key=lambda x: x.created_at)],
    )


@router.post("/rfqs", response_model=list[SourcingRequestOut], status_code=201)
def create_rfq_batch(
    payload: BatchRfqCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[SourcingRequestOut]:
    """Send RFQs to one or multiple matched candidate suppliers for quotation comparison."""
    reqs = create_batch_rfqs(
        db,
        user=current_user,
        breakdown_id=payload.breakdown_id,
        match_report_ids=payload.match_report_ids,
        quantity_requested=payload.quantity_requested,
        urgency=payload.urgency,
        pickup_or_courier=payload.pickup_or_courier,
        notes=payload.notes,
    )
    return [_serialize_sourcing(db, r) for r in reqs]


@router.get("/rfqs/compare", response_model=list[SourcingRequestOut])
def compare_quotations(
    breakdown_id: Optional[int] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[SourcingRequestOut]:
    """Return RFQs & supplier quotations side-by-side for comparison."""
    expire_stale_holds(db)
    db.commit()
    stmt = (
        select(SourcingRequest)
        .options(
            joinedload(SourcingRequest.quotations),
            joinedload(SourcingRequest.confirmations),
            joinedload(SourcingRequest.signoffs),
            joinedload(SourcingRequest.events),
        )
        .order_by(SourcingRequest.created_at.desc())
    )
    if current_user.role != "PLATFORM_ADMIN":
        stmt = stmt.where(SourcingRequest.requester_factory_id == current_user.factory_id)
    if breakdown_id is not None:
        stmt = stmt.where(SourcingRequest.breakdown_id == breakdown_id)
    rows = db.scalars(stmt).unique().all()
    return [_serialize_sourcing(db, r) for r in rows]


@router.post("/sourcing", response_model=SourcingRequestOut, status_code=201)
def create_sourcing(
    payload: SourcingCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SourcingRequestOut:
    req = create_sourcing_request(
        db,
        user=current_user,
        breakdown_id=payload.breakdown_id,
        match_report_id=payload.match_report_id,
        quantity_requested=payload.quantity_requested,
        pickup_or_courier=payload.pickup_or_courier,
        notes=payload.notes,
        urgency=payload.urgency,
        mode=payload.mode,
    )
    return _serialize_sourcing(db, req)


@router.get("/sourcing/outbound", response_model=list[SourcingRequestOut])
def list_outbound_sourcing(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[SourcingRequestOut]:
    expire_stale_holds(db)
    db.commit()
    stmt = (
        select(SourcingRequest)
        .options(
            joinedload(SourcingRequest.quotations),
            joinedload(SourcingRequest.confirmations),
            joinedload(SourcingRequest.signoffs),
            joinedload(SourcingRequest.events),
        )
        .order_by(SourcingRequest.created_at.desc())
    )
    if current_user.role != "PLATFORM_ADMIN":
        stmt = stmt.where(SourcingRequest.requester_factory_id == current_user.factory_id)
    rows = db.scalars(stmt).unique().all()
    return [_serialize_sourcing(db, r) for r in rows]


@router.get("/sourcing/inbound", response_model=list[SourcingRequestOut])
def list_inbound_sourcing(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[SourcingRequestOut]:
    expire_stale_holds(db)
    db.commit()
    stmt = (
        select(SourcingRequest)
        .options(
            joinedload(SourcingRequest.quotations),
            joinedload(SourcingRequest.confirmations),
            joinedload(SourcingRequest.signoffs),
            joinedload(SourcingRequest.events),
        )
        .order_by(SourcingRequest.created_at.desc())
    )
    if current_user.role != "PLATFORM_ADMIN":
        stmt = stmt.where(SourcingRequest.supplier_factory_id == current_user.factory_id)
    rows = db.scalars(stmt).unique().all()
    return [_serialize_sourcing(db, r) for r in rows]


@router.get("/sourcing/history", response_model=list[SourcingRequestOut])
def list_transaction_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[SourcingRequestOut]:
    """Complete facility transaction history (both requester and supplier side)."""
    expire_stale_holds(db)
    db.commit()
    stmt = (
        select(SourcingRequest)
        .options(
            joinedload(SourcingRequest.quotations),
            joinedload(SourcingRequest.confirmations),
            joinedload(SourcingRequest.signoffs),
            joinedload(SourcingRequest.events),
        )
        .order_by(SourcingRequest.updated_at.desc())
    )
    if current_user.role != "PLATFORM_ADMIN":
        stmt = stmt.where(
            or_(
                SourcingRequest.requester_factory_id == current_user.factory_id,
                SourcingRequest.supplier_factory_id == current_user.factory_id,
            )
        )
    rows = db.scalars(stmt).unique().all()
    return [_serialize_sourcing(db, r) for r in rows]


@router.get("/sourcing/{sourcing_id}", response_model=SourcingRequestOut)
def get_sourcing_detail(
    sourcing_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SourcingRequestOut:
    expire_stale_holds(db)
    db.commit()
    req = get_sourcing_with_relations(db, sourcing_id)
    return _serialize_sourcing(db, req)


@router.post("/sourcing/{sourcing_id}/quote", response_model=SourcingRequestOut)
def quote_sourcing(
    sourcing_id: int,
    payload: SubmitQuotationRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SourcingRequestOut:
    req = submit_supplier_quotation(
        db,
        user=current_user,
        sourcing_id=sourcing_id,
        decision=payload.decision,
        confirmed_quantity=payload.confirmed_quantity,
        unit_price=payload.unit_price,
        currency=payload.currency,
        estimated_dispatch_mins=payload.estimated_dispatch_mins,
        valid_duration_mins=payload.valid_duration_mins,
        notes=payload.notes,
    )
    return _serialize_sourcing(db, req)


@router.post("/sourcing/{sourcing_id}/select-quotation", response_model=SourcingRequestOut)
def select_quotation(
    sourcing_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SourcingRequestOut:
    req = select_supplier_quotation(db, user=current_user, sourcing_id=sourcing_id)
    return _serialize_sourcing(db, req)


@router.post("/sourcing/{sourcing_id}/confirm", response_model=SourcingRequestOut)
def confirm_sourcing(
    sourcing_id: int,
    payload: SupplierConfirmationRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SourcingRequestOut:
    req = supplier_confirm_request(
        db,
        user=current_user,
        sourcing_id=sourcing_id,
        decision=payload.decision,
        physical_stock_verified=payload.physical_stock_verified,
        confirmed_quantity=payload.confirmed_quantity,
        confirmed_condition=payload.confirmed_condition,
        ready_for_dispatch_mins=payload.ready_for_dispatch_mins,
        hold_duration_mins=payload.hold_duration_mins,
        agreed_unit_price=payload.agreed_unit_price,
        supplier_remarks=payload.supplier_remarks,
    )
    return _serialize_sourcing(db, req)


@router.post("/sourcing/{sourcing_id}/signoff", response_model=SourcingRequestOut)
def signoff_sourcing(
    sourcing_id: int,
    payload: EngineeringSignoffRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SourcingRequestOut:
    req = submit_engineering_signoff(
        db,
        user=current_user,
        sourcing_id=sourcing_id,
        decision=payload.decision,
        checklist_verified=payload.checklist_verified,
        justification_notes=payload.justification_notes,
    )
    return _serialize_sourcing(db, req)


@router.post("/sourcing/{sourcing_id}/reserve", response_model=SourcingRequestOut)
def reserve_sourcing(
    sourcing_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SourcingRequestOut:
    req = reserve_stock_atomically(db, user=current_user, sourcing_id=sourcing_id)
    return _serialize_sourcing(db, req)


@router.post("/sourcing/{sourcing_id}/dispatch", response_model=SourcingRequestOut)
def dispatch_sourcing(
    sourcing_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SourcingRequestOut:
    req = dispatch_sourcing_request(db, user=current_user, sourcing_id=sourcing_id)
    return _serialize_sourcing(db, req)


@router.post("/sourcing/{sourcing_id}/receive", response_model=SourcingRequestOut)
def receive_sourcing(
    sourcing_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SourcingRequestOut:
    req = receive_and_recover(db, user=current_user, sourcing_id=sourcing_id)
    return _serialize_sourcing(db, req)


@router.post("/sourcing/{sourcing_id}/cancel", response_model=SourcingRequestOut)
def cancel_sourcing(
    sourcing_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SourcingRequestOut:
    req = cancel_sourcing_request(db, user=current_user, sourcing_id=sourcing_id)
    return _serialize_sourcing(db, req)
