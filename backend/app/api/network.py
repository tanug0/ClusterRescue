"""Industrial network map endpoints (OpenStreetMap + Leaflet GeoJSON/node feeds)."""

from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.database import get_db
from app.models.breakdown import BreakdownRequest, MatchReport
from app.models.factory import Factory, User
from app.models.inventory import InventoryItem
from app.schemas.admin import MapCandidateArcOut, MapNodeOut, NetworkMapOut

router = APIRouter(prefix="/network", tags=["Industrial Network Map"])


@router.get("/map", response_model=NetworkMapOut)
def get_network_map(
    breakdown_id: Optional[int] = Query(default=None),
    include_simulated: bool = Query(default=True),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> NetworkMapOut:
    """Return factory cluster nodes and match candidate arcs without leaking private stock."""
    stmt = select(Factory)
    if not include_simulated:
        stmt = stmt.where(Factory.is_simulated.is_(False))
    factories = db.scalars(stmt).all()

    nodes: list[MapNodeOut] = []
    factory_lookup: dict[int, Factory] = {}
    for f in factories:
        factory_lookup[f.id] = f
        shared_items = db.scalars(
            select(InventoryItem).where(
                InventoryItem.factory_id == f.id,
                InventoryItem.visibility_tier.in_(["CLUSTER_PARTNERS", "NETWORK_PUBLIC"]),
            )
        ).all()
        active_brk_count = len(
            db.scalars(
                select(BreakdownRequest.id).where(
                    BreakdownRequest.factory_id == f.id,
                    BreakdownRequest.status.in_(
                        ["OPEN", "MATCHING", "SOURCING_IN_PROGRESS", "PART_RESERVED", "IN_TRANSIT"]
                    ),
                )
            ).all()
        )
        nodes.append(
            MapNodeOut(
                factory_id=f.id,
                name=f.name,
                city=f.city,
                state=f.state,
                industry_sector=f.industry_sector,
                latitude=f.latitude,
                longitude=f.longitude,
                verification_status=f.verification_status,
                is_simulated=f.is_simulated,
                emergency_dispatch_available=f.emergency_dispatch_available,
                shared_parts_count=len(shared_items),
                shared_units_available=sum(max(0, i.quantity_on_hand - i.quantity_reserved) for i in shared_items),
                active_breakdowns_count=active_brk_count,
            )
        )

    candidate_arcs: list[MapCandidateArcOut] = []
    if breakdown_id is not None:
        brk = db.get(BreakdownRequest, breakdown_id)
        if brk and (current_user.role == "PLATFORM_ADMIN" or brk.factory_id == current_user.factory_id):
            req_f = factory_lookup.get(brk.factory_id) or db.get(Factory, brk.factory_id)
            reports = db.scalars(
                select(MatchReport)
                .where(
                    MatchReport.breakdown_id == brk.id,
                    MatchReport.match_tier.in_(["EXACT_MATCH", "POTENTIAL_ALTERNATIVE"]),
                )
                .order_by(MatchReport.id.desc())
            ).all()
            seen_items: set[int] = set()
            if req_f:
                for rep in reports:
                    if rep.inventory_item_id in seen_items:
                        continue
                    seen_items.add(rep.inventory_item_id)
                    sup_f = factory_lookup.get(rep.supplier_factory_id) or db.get(Factory, rep.supplier_factory_id)
                    item = db.get(InventoryItem, rep.inventory_item_id)
                    if sup_f and item:
                        candidate_arcs.append(
                            MapCandidateArcOut(
                                report_id=rep.id,
                                supplier_factory_id=sup_f.id,
                                supplier_name=sup_f.name,
                                from_lat=sup_f.latitude,
                                from_lng=sup_f.longitude,
                                to_lat=req_f.latitude,
                                to_lng=req_f.longitude,
                                match_tier=rep.match_tier,
                                compatibility_score=rep.compatibility_score,
                                recovery_score=rep.recovery_score,
                                distance_km=rep.distance_km,
                                estimated_total_recovery_mins=rep.estimated_total_recovery_mins,
                                part_name=item.part_name,
                            )
                        )

    return NetworkMapOut(
        nodes=nodes,
        candidate_arcs=candidate_arcs,
        selected_breakdown_id=breakdown_id,
    )
