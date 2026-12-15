"""Sourcing, RFQ, quotation comparison, atomic stock reservation, hold expiry, and audit events."""

import json
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import HTTPException
from sqlalchemy import select, update
from sqlalchemy.orm import Session, joinedload

from app.api.deps import record_audit_log
from app.config import get_settings
from app.models.breakdown import BreakdownRequest, MatchReport
from app.models.factory import User
from app.models.inventory import InventoryItem
from app.models.sourcing import (
    EngineeringSignoff,
    SourcingEvent,
    SourcingRequest,
    SupplierConfirmation,
    SupplierQuotation,
)


def _as_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def expire_stale_holds(db: Session) -> int:
    """Release expired stock holds and mark expired quotations."""
    now = datetime.now(timezone.utc)
    expired_count = 0

    reserved_reqs = db.scalars(
        select(SourcingRequest).where(SourcingRequest.status == "RESERVED")
    ).all()
    for req in reserved_reqs:
        exp = _as_utc(req.hold_expires_at)
        if exp is not None and exp <= now:
            item = db.get(InventoryItem, req.inventory_item_id)
            if item:
                item.quantity_reserved = max(0, item.quantity_reserved - req.quantity_requested)
            req.status = "EXPIRED"
            db.add(
                SourcingEvent(
                    sourcing_request_id=req.id,
                    actor_user_id=None,
                    from_status="RESERVED",
                    to_status="EXPIRED",
                    summary="Reservation hold expired automatically; stock released.",
                )
            )
            expired_count += 1

    # Also expire elapsed quotations
    open_quotes = db.scalars(
        select(SupplierQuotation).where(SupplierQuotation.status == "SUBMITTED")
    ).all()
    for q in open_quotes:
        val_until = _as_utc(q.valid_until)
        if val_until is not None and val_until <= now:
            q.status = "EXPIRED"
            parent = db.get(SourcingRequest, q.sourcing_request_id)
            if parent and parent.status == "SUPPLIER_RESPONDED":
                parent.status = "EXPIRED"
                db.add(
                    SourcingEvent(
                        sourcing_request_id=parent.id,
                        actor_user_id=None,
                        from_status="SUPPLIER_RESPONDED",
                        to_status="EXPIRED",
                        summary="Supplier quotation validity window elapsed.",
                    )
                )
                expired_count += 1

    if expired_count > 0:
        db.flush()
    return expired_count


def create_sourcing_request(
    db: Session,
    *,
    user: User,
    breakdown_id: int,
    match_report_id: int,
    quantity_requested: int,
    pickup_or_courier: str,
    notes: Optional[str],
    urgency: str = "CRITICAL_LINE_DOWN",
    mode: str = "DIRECT",
    rfq_group_code: Optional[str] = None,
) -> SourcingRequest:
    brk = db.get(BreakdownRequest, breakdown_id)
    if not brk:
        raise HTTPException(status_code=404, detail="Breakdown request not found")
    if user.role != "PLATFORM_ADMIN" and brk.factory_id != user.factory_id:
        raise HTTPException(status_code=403, detail="Cannot initiate sourcing for another factory's breakdown")

    report = db.get(MatchReport, match_report_id)
    if not report or report.breakdown_id != brk.id:
        raise HTTPException(status_code=404, detail="Match report not found for this breakdown")
    if report.match_tier == "INCOMPATIBLE":
        raise HTTPException(status_code=400, detail="Cannot request an INCOMPATIBLE part")

    item = db.get(InventoryItem, report.inventory_item_id)
    if not item or item.quantity_available < 1:
        raise HTTPException(status_code=409, detail="Selected inventory item no longer has available stock")

    initial_status = "RFQ_CREATED" if mode == "RFQ" else "REQUESTED"
    req = SourcingRequest(
        breakdown_id=brk.id,
        requester_factory_id=brk.factory_id,
        supplier_factory_id=report.supplier_factory_id,
        inventory_item_id=item.id,
        match_report_id=report.id,
        rfq_group_code=rfq_group_code,
        urgency=urgency or brk.urgency,
        quantity_requested=min(quantity_requested, item.quantity_available),
        status=initial_status,
        requires_engineering_signoff=report.requires_engineering_signoff,
        pickup_or_courier=pickup_or_courier,
        agreed_unit_price=item.unit_price_estimate,
        notes=notes,
    )
    db.add(req)
    db.flush()

    if brk.status in ("OPEN", "MATCHING"):
        brk.status = "SOURCING_IN_PROGRESS"

    db.add(
        SourcingEvent(
            sourcing_request_id=req.id,
            actor_user_id=user.id,
            from_status=None,
            to_status=initial_status,
            summary=(
                f"RFQ issued ({rfq_group_code or 'single'}) for {req.quantity_requested}x {item.part_name} ({item.sku})."
                if mode == "RFQ"
                else f"Availability & hold requested for {req.quantity_requested}x {item.part_name} ({item.sku})."
            ),
        )
    )
    record_audit_log(
        db,
        actor_user_id=user.id,
        factory_id=brk.factory_id,
        action="RFQ_CREATED" if mode == "RFQ" else "SOURCING_REQUESTED",
        entity_type="sourcing_request",
        entity_id=str(req.id),
        details={"breakdown_id": brk.id, "supplier_factory_id": report.supplier_factory_id, "rfq_group": rfq_group_code},
    )
    db.commit()
    return get_sourcing_with_relations(db, req.id)


def create_batch_rfqs(
    db: Session,
    *,
    user: User,
    breakdown_id: int,
    match_report_ids: list[int],
    quantity_requested: int,
    urgency: str,
    pickup_or_courier: str,
    notes: Optional[str],
) -> list[SourcingRequest]:
    now = datetime.now(timezone.utc)
    existing_cnt = len(db.scalars(select(SourcingRequest.id)).all()) + 1
    group_code = f"RFQ-{now.year}-{existing_cnt + 200:04d}"

    created: list[SourcingRequest] = []
    for rep_id in dict.fromkeys(match_report_ids):
        req = create_sourcing_request(
            db,
            user=user,
            breakdown_id=breakdown_id,
            match_report_id=rep_id,
            quantity_requested=quantity_requested,
            pickup_or_courier=pickup_or_courier,
            notes=notes,
            urgency=urgency,
            mode="RFQ",
            rfq_group_code=group_code,
        )
        created.append(req)
    return created


def submit_supplier_quotation(
    db: Session,
    *,
    user: User,
    sourcing_id: int,
    decision: str,
    confirmed_quantity: int,
    unit_price: float,
    currency: str,
    estimated_dispatch_mins: int,
    valid_duration_mins: int,
    notes: Optional[str],
) -> SourcingRequest:
    req = get_sourcing_with_relations(db, sourcing_id)
    if user.role != "PLATFORM_ADMIN" and user.factory_id != req.supplier_factory_id:
        raise HTTPException(status_code=403, detail="Only the supplier factory can submit a quotation")
    if req.status not in ("RFQ_CREATED", "REQUESTED"):
        raise HTTPException(status_code=409, detail=f"Cannot quote request in status {req.status}")

    prev_status = req.status
    now = datetime.now(timezone.utc)
    valid_until = now + timedelta(minutes=valid_duration_mins)

    if decision == "REJECTED" or confirmed_quantity <= 0:
        req.status = "REJECTED"
        db.add(
            SupplierQuotation(
                sourcing_request_id=req.id,
                supplier_user_id=user.id,
                confirmed_quantity=0,
                unit_price=0.0,
                total_price=0.0,
                currency=currency.upper(),
                estimated_dispatch_mins=0,
                valid_until=valid_until,
                notes=notes or "RFQ declined by supplier",
                status="REJECTED",
            )
        )
        db.add(
            SourcingEvent(
                sourcing_request_id=req.id,
                actor_user_id=user.id,
                from_status=prev_status,
                to_status="REJECTED",
                summary=f"Supplier rejected RFQ: {notes or 'Unable to fulfill'}",
            )
        )
    else:
        total_price = round(unit_price * confirmed_quantity, 2)
        db.add(
            SupplierQuotation(
                sourcing_request_id=req.id,
                supplier_user_id=user.id,
                confirmed_quantity=confirmed_quantity,
                unit_price=round(unit_price, 2),
                total_price=total_price,
                currency=currency.upper(),
                estimated_dispatch_mins=estimated_dispatch_mins,
                valid_until=valid_until,
                notes=notes,
                status="SUBMITTED",
            )
        )
        req.status = "SUPPLIER_RESPONDED"
        req.agreed_unit_price = round(unit_price, 2)
        db.add(
            SourcingEvent(
                sourcing_request_id=req.id,
                actor_user_id=user.id,
                from_status=prev_status,
                to_status="SUPPLIER_RESPONDED",
                summary=(
                    f"Supplier quoted {confirmed_quantity} unit(s) at {currency.upper()} {unit_price:.2f}/unit "
                    f"(Total {total_price:.2f}); dispatch est. {estimated_dispatch_mins} mins."
                ),
            )
        )

    record_audit_log(
        db,
        actor_user_id=user.id,
        factory_id=req.supplier_factory_id,
        action="SUPPLIER_QUOTATION_SUBMITTED" if decision != "REJECTED" else "RFQ_REJECTED",
        entity_type="sourcing_request",
        entity_id=str(req.id),
        details={"unit_price": unit_price, "confirmed_quantity": confirmed_quantity},
    )
    db.commit()
    return get_sourcing_with_relations(db, req.id)


def select_supplier_quotation(
    db: Session,
    *,
    user: User,
    sourcing_id: int,
) -> SourcingRequest:
    expire_stale_holds(db)
    req = get_sourcing_with_relations(db, sourcing_id)
    if user.role != "PLATFORM_ADMIN" and user.factory_id != req.requester_factory_id:
        raise HTTPException(status_code=403, detail="Only the requesting factory can select a quotation")
    if req.status != "SUPPLIER_RESPONDED":
        raise HTTPException(status_code=409, detail=f"Cannot select quotation in status {req.status}")

    active_quote = next(
        (q for q in sorted(req.quotations, key=lambda x: x.created_at, reverse=True) if q.status == "SUBMITTED"),
        None,
    )
    if not active_quote:
        raise HTTPException(status_code=409, detail="No valid active quotation available to select")

    active_quote.status = "SELECTED"
    req.quantity_requested = min(req.quantity_requested, active_quote.confirmed_quantity)
    req.agreed_unit_price = active_quote.unit_price
    req.status = "QUOTATION_SELECTED"

    db.add(
        SourcingEvent(
            sourcing_request_id=req.id,
            actor_user_id=user.id,
            from_status="SUPPLIER_RESPONDED",
            to_status="QUOTATION_SELECTED",
            summary=(
                f"Selected quotation #{active_quote.id} ({active_quote.currency} {active_quote.unit_price:.2f}/unit "
                f"for {req.quantity_requested}x). Awaiting final supplier stock confirmation."
            ),
        )
    )
    record_audit_log(
        db,
        actor_user_id=user.id,
        factory_id=req.requester_factory_id,
        action="QUOTATION_SELECTED",
        entity_type="sourcing_request",
        entity_id=str(req.id),
        details={"quotation_id": active_quote.id, "unit_price": active_quote.unit_price},
    )
    db.commit()
    return get_sourcing_with_relations(db, req.id)


def supplier_confirm_request(
    db: Session,
    *,
    user: User,
    sourcing_id: int,
    decision: str,
    physical_stock_verified: bool,
    confirmed_quantity: int,
    confirmed_condition: str,
    ready_for_dispatch_mins: int,
    hold_duration_mins: int,
    agreed_unit_price: Optional[float],
    supplier_remarks: Optional[str],
) -> SourcingRequest:
    req = get_sourcing_with_relations(db, sourcing_id)
    if user.role != "PLATFORM_ADMIN" and user.factory_id != req.supplier_factory_id:
        raise HTTPException(status_code=403, detail="Only the supplier factory can confirm availability")
    if req.status not in ("REQUESTED", "RFQ_CREATED", "QUOTATION_SELECTED"):
        raise HTTPException(status_code=409, detail=f"Cannot confirm request in status {req.status}")

    now = datetime.now(timezone.utc)
    hold_until = now + timedelta(minutes=hold_duration_mins)

    db.add(
        SupplierConfirmation(
            sourcing_request_id=req.id,
            confirmed_by=user.id,
            physical_stock_verified=physical_stock_verified,
            confirmed_quantity=confirmed_quantity,
            confirmed_condition=confirmed_condition,
            ready_for_dispatch_mins=ready_for_dispatch_mins,
            hold_valid_until=hold_until,
            supplier_remarks=supplier_remarks,
            decision=decision,
        )
    )

    prev_status = req.status
    if decision == "DECLINED" or confirmed_quantity <= 0 or not physical_stock_verified:
        req.status = "DECLINED"
        summary = f"Supplier declined request: {supplier_remarks or 'Physical stock unavailable'}"
    else:
        req.quantity_requested = min(req.quantity_requested, confirmed_quantity)
        req.hold_expires_at = hold_until
        if agreed_unit_price is not None:
            req.agreed_unit_price = agreed_unit_price
        req.status = "SUPPLIER_CONFIRMED"
        summary = (
            f"Supplier verified {confirmed_quantity}x ({confirmed_condition}); "
            f"ready for dispatch in {ready_for_dispatch_mins} mins."
        )

    db.add(
        SourcingEvent(
            sourcing_request_id=req.id,
            actor_user_id=user.id,
            from_status=prev_status,
            to_status=req.status,
            summary=summary,
        )
    )
    record_audit_log(
        db,
        actor_user_id=user.id,
        factory_id=req.supplier_factory_id,
        action=f"SUPPLIER_CONFIRM_{decision}",
        entity_type="sourcing_request",
        entity_id=str(req.id),
        details={"confirmed_quantity": confirmed_quantity},
    )
    db.commit()
    return get_sourcing_with_relations(db, req.id)


def submit_engineering_signoff(
    db: Session,
    *,
    user: User,
    sourcing_id: int,
    decision: str,
    checklist_verified: list[str],
    justification_notes: str,
) -> SourcingRequest:
    req = get_sourcing_with_relations(db, sourcing_id)
    if user.role not in ("MAINTENANCE_ENGINEER", "PLATFORM_ADMIN"):
        raise HTTPException(
            status_code=403,
            detail="Only a MAINTENANCE_ENGINEER or PLATFORM_ADMIN can submit engineering sign-off",
        )
    if user.role != "PLATFORM_ADMIN" and user.factory_id != req.requester_factory_id:
        raise HTTPException(status_code=403, detail="Only the requesting factory's engineer can sign off")
    if req.status not in ("REQUESTED", "QUOTATION_SELECTED", "SUPPLIER_CONFIRMED"):
        raise HTTPException(status_code=409, detail=f"Cannot sign off in status {req.status}")

    db.add(
        EngineeringSignoff(
            sourcing_request_id=req.id,
            engineer_user_id=user.id,
            decision=decision,
            checklist_verified_json=json.dumps(checklist_verified),
            justification_notes=justification_notes,
        )
    )

    prev_status = req.status
    if decision == "APPROVED":
        if req.status == "SUPPLIER_CONFIRMED":
            req.status = "ENGINEERING_APPROVED"
        summary = f"Engineering sign-off APPROVED ({len(checklist_verified)} checks verified): {justification_notes}"
    else:
        req.status = "CANCELLED"
        summary = f"Engineering sign-off REJECTED: {justification_notes}"

    db.add(
        SourcingEvent(
            sourcing_request_id=req.id,
            actor_user_id=user.id,
            from_status=prev_status,
            to_status=req.status,
            summary=summary,
        )
    )
    record_audit_log(
        db,
        actor_user_id=user.id,
        factory_id=req.requester_factory_id,
        action=f"ENGINEERING_SIGNOFF_{decision}",
        entity_type="sourcing_request",
        entity_id=str(req.id),
        details={"checklist_count": len(checklist_verified)},
    )
    db.commit()
    return get_sourcing_with_relations(db, req.id)


def reserve_stock_atomically(db: Session, *, user: User, sourcing_id: int) -> SourcingRequest:
    expire_stale_holds(db)
    req = get_sourcing_with_relations(db, sourcing_id)

    if user.role != "PLATFORM_ADMIN" and user.factory_id not in (req.requester_factory_id, req.supplier_factory_id):
        raise HTTPException(status_code=403, detail="Access denied")

    has_approval = any(s.decision == "APPROVED" for s in req.signoffs)
    if req.requires_engineering_signoff and not has_approval:
        raise HTTPException(
            status_code=409,
            detail="Mandatory engineering verification sign-off is required before reserving this candidate",
        )

    if req.status not in ("SUPPLIER_CONFIRMED", "ENGINEERING_APPROVED"):
        raise HTTPException(
            status_code=409,
            detail=f"Request must be SUPPLIER_CONFIRMED (or ENGINEERING_APPROVED) before reserving; current={req.status}",
        )

    # Atomic SQL update prevents concurrent double-booking
    res = db.execute(
        update(InventoryItem)
        .where(
            InventoryItem.id == req.inventory_item_id,
            (InventoryItem.quantity_on_hand - InventoryItem.quantity_reserved) >= req.quantity_requested,
        )
        .values(quantity_reserved=InventoryItem.quantity_reserved + req.quantity_requested)
    )
    if res.rowcount == 0:
        db.add(
            SourcingEvent(
                sourcing_request_id=req.id,
                actor_user_id=user.id,
                from_status=req.status,
                to_status=req.status,
                summary="Reservation failed: insufficient unreserved stock remaining.",
            )
        )
        record_audit_log(
            db,
            actor_user_id=user.id,
            factory_id=req.requester_factory_id,
            action="RESERVATION_FAILED_INSUFFICIENT_STOCK",
            entity_type="sourcing_request",
            entity_id=str(req.id),
            details={"quantity_requested": req.quantity_requested},
        )
        db.commit()
        raise HTTPException(
            status_code=409,
            detail="Insufficient unreserved stock remaining; another reservation consumed available quantity",
        )

    settings = get_settings()
    prev_status = req.status
    req.status = "RESERVED"
    if req.hold_expires_at is None:
        req.hold_expires_at = datetime.now(timezone.utc) + timedelta(minutes=settings.hold_expiry_minutes)

    brk = db.get(BreakdownRequest, req.breakdown_id)
    if brk and brk.status not in ("IN_TRANSIT", "RECOVERED"):
        brk.status = "PART_RESERVED"

    db.add(
        SourcingEvent(
            sourcing_request_id=req.id,
            actor_user_id=user.id,
            from_status=prev_status,
            to_status="RESERVED",
            summary=f"Reserved {req.quantity_requested} unit(s) atomically until hold expiry.",
        )
    )
    record_audit_log(
        db,
        actor_user_id=user.id,
        factory_id=req.requester_factory_id,
        action="STOCK_RESERVED",
        entity_type="sourcing_request",
        entity_id=str(req.id),
        details={"quantity_reserved": req.quantity_requested},
    )
    db.commit()
    return get_sourcing_with_relations(db, req.id)


def dispatch_sourcing_request(db: Session, *, user: User, sourcing_id: int) -> SourcingRequest:
    req = get_sourcing_with_relations(db, sourcing_id)
    if user.role != "PLATFORM_ADMIN" and user.factory_id != req.supplier_factory_id:
        raise HTTPException(status_code=403, detail="Only supplier factory can dispatch")
    if req.status != "RESERVED":
        raise HTTPException(status_code=409, detail=f"Cannot dispatch from status {req.status}")

    req.status = "DISPATCHED"
    brk = db.get(BreakdownRequest, req.breakdown_id)
    if brk and brk.status != "RECOVERED":
        brk.status = "IN_TRANSIT"

    db.add(
        SourcingEvent(
            sourcing_request_id=req.id,
            actor_user_id=user.id,
            from_status="RESERVED",
            to_status="DISPATCHED",
            summary="Part dispatched from supplier facility and marked in transit.",
        )
    )
    record_audit_log(
        db,
        actor_user_id=user.id,
        factory_id=req.supplier_factory_id,
        action="SOURCING_DISPATCHED",
        entity_type="sourcing_request",
        entity_id=str(req.id),
        details={},
    )
    db.commit()
    return get_sourcing_with_relations(db, req.id)


def receive_and_recover(db: Session, *, user: User, sourcing_id: int) -> SourcingRequest:
    req = get_sourcing_with_relations(db, sourcing_id)
    if user.role != "PLATFORM_ADMIN" and user.factory_id != req.requester_factory_id:
        raise HTTPException(status_code=403, detail="Only requesting factory can confirm receipt and recovery")
    if req.status not in ("RESERVED", "DISPATCHED"):
        raise HTTPException(status_code=409, detail=f"Cannot mark received from status {req.status}")

    item = db.get(InventoryItem, req.inventory_item_id)
    if item:
        item.quantity_reserved = max(0, item.quantity_reserved - req.quantity_requested)
        item.quantity_on_hand = max(0, item.quantity_on_hand - req.quantity_requested)

    prev_status = req.status
    req.status = "RECEIVED"

    now = datetime.now(timezone.utc)
    brk = db.get(BreakdownRequest, req.breakdown_id)
    if brk:
        brk.status = "RECOVERED"
        brk.recovered_at = now

    db.add(
        SourcingEvent(
            sourcing_request_id=req.id,
            actor_user_id=user.id,
            from_status=prev_status,
            to_status="RECEIVED",
            summary="Spare part received, installed, and production line marked RECOVERED.",
        )
    )
    record_audit_log(
        db,
        actor_user_id=user.id,
        factory_id=req.requester_factory_id,
        action="PRODUCTION_RECOVERED",
        entity_type="breakdown_request",
        entity_id=str(req.breakdown_id),
        details={"sourcing_request_id": req.id, "qty": req.quantity_requested},
    )
    db.commit()
    return get_sourcing_with_relations(db, req.id)


def cancel_sourcing_request(db: Session, *, user: User, sourcing_id: int) -> SourcingRequest:
    req = get_sourcing_with_relations(db, sourcing_id)
    if user.role != "PLATFORM_ADMIN" and user.factory_id not in (req.requester_factory_id, req.supplier_factory_id):
        raise HTTPException(status_code=403, detail="Access denied")
    if req.status in ("RECEIVED", "CANCELLED", "DECLINED", "REJECTED", "EXPIRED"):
        raise HTTPException(status_code=409, detail=f"Cannot cancel request in terminal status {req.status}")

    prev_status = req.status
    if prev_status in ("RESERVED", "DISPATCHED"):
        item = db.get(InventoryItem, req.inventory_item_id)
        if item:
            item.quantity_reserved = max(0, item.quantity_reserved - req.quantity_requested)

    req.status = "CANCELLED"
    db.add(
        SourcingEvent(
            sourcing_request_id=req.id,
            actor_user_id=user.id,
            from_status=prev_status,
            to_status="CANCELLED",
            summary="Sourcing request cancelled and any reserved stock released.",
        )
    )
    record_audit_log(
        db,
        actor_user_id=user.id,
        factory_id=user.factory_id,
        action="SOURCING_CANCELLED",
        entity_type="sourcing_request",
        entity_id=str(req.id),
        details={"from_status": prev_status},
    )
    db.commit()
    return get_sourcing_with_relations(db, req.id)


def get_sourcing_with_relations(db: Session, sourcing_id: int) -> SourcingRequest:
    req = db.scalar(
        select(SourcingRequest)
        .options(
            joinedload(SourcingRequest.quotations),
            joinedload(SourcingRequest.confirmations),
            joinedload(SourcingRequest.signoffs),
            joinedload(SourcingRequest.events),
        )
        .where(SourcingRequest.id == sourcing_id)
    )
    if not req:
        raise HTTPException(status_code=404, detail="Sourcing request not found")
    return req
