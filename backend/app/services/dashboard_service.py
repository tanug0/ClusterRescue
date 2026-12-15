"""Real-database operational business metrics service (no fabricated savings or traction)."""

from datetime import datetime, timezone
from typing import Any, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.breakdown import BreakdownRequest, MatchReport
from app.models.factory import Factory, User
from app.models.inventory import InventoryItem
from app.models.sourcing import SourcingRequest, SupplierConfirmation, SupplierQuotation
from app.services.sourcing_service import expire_stale_holds


def _as_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def build_recovery_dashboard(db: Session, current_user: User) -> dict[str, Any]:
    """Compute strictly DB-derived operational metrics without fabricated claims."""
    expire_stale_holds(db)

    brk_stmt = select(BreakdownRequest).order_by(BreakdownRequest.created_at.desc())
    src_stmt = select(SourcingRequest)
    if current_user.role != "PLATFORM_ADMIN" and current_user.factory_id is not None:
        brk_stmt = brk_stmt.where(BreakdownRequest.factory_id == current_user.factory_id)
        src_stmt = src_stmt.where(
            (SourcingRequest.requester_factory_id == current_user.factory_id)
            | (SourcingRequest.supplier_factory_id == current_user.factory_id)
        )

    breakdowns = db.scalars(brk_stmt).all()
    sourcing_reqs = db.scalars(src_stmt).all()
    sourcing_ids = [s.id for s in sourcing_reqs]

    active_statuses = {"OPEN", "MATCHING", "SOURCING_IN_PROGRESS", "PART_RESERVED", "IN_TRANSIT"}
    active_breakdowns = [b for b in breakdowns if b.status in active_statuses]
    recovered_breakdowns = [b for b in breakdowns if b.status == "RECOVERED"]

    quotations = (
        db.scalars(select(SupplierQuotation).where(SupplierQuotation.sourcing_request_id.in_(sourcing_ids))).all()
        if sourcing_ids
        else []
    )
    confirmations = (
        db.scalars(
            select(SupplierConfirmation).where(
                SupplierConfirmation.sourcing_request_id.in_(sourcing_ids),
                SupplierConfirmation.decision.in_(["CONFIRMED", "PARTIAL"]),
            )
        ).all()
        if sourcing_ids
        else []
    )

    # Compute average supplier response time strictly when >= 1 real quotation/confirmation timestamp pair exists
    req_by_id = {s.id: s for s in sourcing_reqs}
    response_deltas_mins: list[float] = []
    for q in quotations:
        parent = req_by_id.get(q.sourcing_request_id)
        if parent:
            t1 = _as_utc(parent.created_at)
            t2 = _as_utc(q.created_at)
            if t1 and t2 and t2 >= t1:
                response_deltas_mins.append((t2 - t1).total_seconds() / 60.0)
    if not response_deltas_mins:
        for c in confirmations:
            parent = req_by_id.get(c.sourcing_request_id)
            if parent:
                t1 = _as_utc(parent.created_at)
                t2 = _as_utc(c.created_at)
                if t1 and t2 and t2 >= t1:
                    response_deltas_mins.append((t2 - t1).total_seconds() / 60.0)

    avg_response_mins = (
        round(sum(response_deltas_mins) / len(response_deltas_mins), 1)
        if len(response_deltas_mins) >= 1
        else None
    )

    factories = db.scalars(
        select(Factory).where(Factory.verification_status.in_(["VERIFIED", "SIMULATED_DEMO"]))
    ).all()
    shared_items = db.scalars(
        select(InventoryItem).where(
            InventoryItem.visibility_tier.in_(["CLUSTER_PARTNERS", "NETWORK_PUBLIC", "RFQ_ONLY"])
        )
    ).all()
    shared_units = sum(max(0, i.quantity_on_hand - i.quantity_reserved) for i in shared_items)
    reserved_units_total = sum(max(0, i.quantity_reserved) for i in db.scalars(select(InventoryItem)).all())

    funnel_counts = {
        "OPEN": sum(1 for b in breakdowns if b.status == "OPEN"),
        "MATCHING": sum(1 for b in breakdowns if b.status == "MATCHING"),
        "SOURCING_IN_PROGRESS": sum(1 for b in breakdowns if b.status == "SOURCING_IN_PROGRESS"),
        "PART_RESERVED": sum(1 for b in breakdowns if b.status == "PART_RESERVED"),
        "IN_TRANSIT": sum(1 for b in breakdowns if b.status == "IN_TRANSIT"),
        "RECOVERED": len(recovered_breakdowns),
    }

    recent_list = []
    for b in breakdowns[:8]:
        f = db.get(Factory, b.factory_id)
        matches_count = len(
            db.scalars(
                select(MatchReport.id).where(
                    MatchReport.breakdown_id == b.id,
                    MatchReport.match_tier.in_(["EXACT_MATCH", "POTENTIAL_ALTERNATIVE"]),
                )
            ).all()
        )
        recent_list.append({
            "id": b.id,
            "request_code": b.request_code,
            "factory_name": f.name if f else "Factory",
            "factory_is_simulated": f.is_simulated if f else False,
            "machine_name": b.machine_name,
            "part_name_requested": b.part_name_requested,
            "urgency": b.urgency,
            "status": b.status,
            "downtime_cost_per_hr": b.downtime_cost_per_hr,
            "currency": b.currency,
            "viable_matches_count": matches_count,
            "breakdown_started_at": b.breakdown_started_at,
            "recovered_at": b.recovered_at,
        })

    return {
        "active_breakdowns": len(active_breakdowns),
        "critical_line_down_count": sum(
            1 for b in active_breakdowns if b.urgency == "CRITICAL_LINE_DOWN"
        ),
        "open_rfqs_count": sum(
            1
            for s in sourcing_reqs
            if s.status in ("RFQ_CREATED", "REQUESTED", "SUPPLIER_RESPONDED", "QUOTATION_SELECTED")
        ),
        "quotations_received_count": len(quotations),
        "confirmed_supplier_responses_count": len(confirmations),
        "sourcing_in_progress_count": sum(
            1
            for s in sourcing_reqs
            if s.status in ("RFQ_CREATED", "REQUESTED", "SUPPLIER_RESPONDED", "QUOTATION_SELECTED", "SUPPLIER_CONFIRMED", "ENGINEERING_APPROVED")
        ),
        "parts_reserved_or_in_transit_count": sum(
            1 for s in sourcing_reqs if s.status in ("RESERVED", "DISPATCHED")
        ),
        "parts_currently_reserved_units": reserved_units_total,
        "shared_inventory_records_count": len(shared_items),
        "completed_sourcing_transactions_count": sum(
            1 for s in sourcing_reqs if s.status == "RECEIVED"
        ),
        "recovered_breakdowns_count": len(recovered_breakdowns),
        "average_supplier_response_mins": avg_response_mins,
        "network_verified_factories": sum(1 for f in factories if f.verification_status == "VERIFIED"),
        "simulated_factories_count": sum(1 for f in factories if f.is_simulated),
        "shared_spare_units_available": shared_units,
        "recent_breakdowns": recent_list,
        "funnel_counts": funnel_counts,
    }
