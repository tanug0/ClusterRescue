"""Deterministic spare-part matching & Explainable Match Intelligence Report endpoints."""

import json

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.database import get_db
from app.models.breakdown import BreakdownRequest, MatchReport
from app.models.factory import Factory, User
from app.models.inventory import InventoryItem
from app.schemas.matching import MatchCandidateOut, MatchExecutionResponse
from app.services.matching.engine import run_deterministic_matching

router = APIRouter(tags=["Matching & Intelligence"])


@router.post("/breakdowns/{breakdown_id}/match", response_model=MatchExecutionResponse)
def execute_matching(
    breakdown_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MatchExecutionResponse:
    """Run deterministic specification matching and recovery ranking for a breakdown."""
    brk = db.get(BreakdownRequest, breakdown_id)
    if not brk:
        raise HTTPException(status_code=404, detail="Breakdown request not found")
    if current_user.role != "PLATFORM_ADMIN" and brk.factory_id != current_user.factory_id:
        raise HTTPException(status_code=403, detail="Cannot run matching for another factory's breakdown")

    result = run_deterministic_matching(db, breakdown_id)
    return MatchExecutionResponse(**result)


@router.get("/match-reports/{report_id}", response_model=MatchCandidateOut)
def get_match_report(
    report_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MatchCandidateOut:
    """Fetch a persisted Explainable Match Intelligence Report."""
    report = db.get(MatchReport, report_id)
    if not report:
        raise HTTPException(status_code=404, detail="Match report not found")

    brk = db.get(BreakdownRequest, report.breakdown_id)
    if not brk:
        raise HTTPException(status_code=404, detail="Parent breakdown not found")
    if (
        current_user.role != "PLATFORM_ADMIN"
        and current_user.factory_id not in (brk.factory_id, report.supplier_factory_id)
    ):
        raise HTTPException(status_code=403, detail="Access denied")

    item = db.get(InventoryItem, report.inventory_item_id)
    supplier = db.get(Factory, report.supplier_factory_id)
    if not item or not supplier:
        raise HTTPException(status_code=404, detail="Candidate item or supplier not found")

    payload = json.loads(report.report_json)
    proj = payload.get("recovery_projection") or {
        "distance_km": report.distance_km,
        "confirm_estimate_mins": 15,
        "handling_mins": item.handling_lead_time_mins,
        "transit_mins": report.estimated_transit_mins,
        "total_recovery_mins": report.estimated_total_recovery_mins,
        "oem_baseline_mins": 2880,
        "hours_saved": round(max(0.0, (2880 - report.estimated_total_recovery_mins) / 60.0), 1),
        "estimated_downtime_saved": report.estimated_downtime_saved,
        "currency": brk.currency,
    }

    return MatchCandidateOut(
        report_id=report.id,
        breakdown_id=brk.id,
        inventory_item_id=item.id,
        supplier_factory_id=supplier.id,
        supplier_factory_name=supplier.name,
        supplier_city=supplier.city,
        supplier_verification_status=supplier.verification_status,
        supplier_is_simulated=supplier.is_simulated,
        supplier_emergency_dispatch=supplier.emergency_dispatch_available,
        part_sku=item.sku,
        part_name=item.part_name,
        category_code=item.category_code,
        manufacturer=item.manufacturer,
        manufacturer_part_no=item.manufacturer_part_no,
        condition=item.condition,
        quantity_available=item.quantity_available,
        quantity_needed=brk.quantity_needed,
        is_critical_safety_stock=item.is_critical_safety_stock,
        unit_price_estimate=item.unit_price_estimate,
        currency=item.currency,
        match_tier=report.match_tier,
        classification_reason=payload.get("classification_reason", ""),
        mandatory_specs_matched=payload.get("mandatory_specs_matched", len(payload.get("matched_specs", []))),
        mandatory_specs_total=payload.get(
            "mandatory_specs_total",
            len(payload.get("matched_specs", [])) + len(payload.get("missing_specs", [])),
        ),
        compatibility_score=report.compatibility_score,
        recovery_score=report.recovery_score,
        requires_engineering_signoff=report.requires_engineering_signoff,
        spec_completeness_pct=item.spec_completeness_pct,
        matched_specs=payload.get("matched_specs", []),
        technical_differences=payload.get("technical_differences", []),
        missing_specs=payload.get("missing_specs", []),
        disqualifiers=payload.get("disqualifiers", []),
        stock_and_safety_flags=payload.get("stock_and_safety_flags", []),
        verification_checklist=payload.get("verification_checklist", []),
        recovery_projection=proj,
        generated_at=report.generated_at,
    )
