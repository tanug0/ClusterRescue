"""Deterministic specification-based compatibility analysis & Explainable Match Intelligence engine."""

import json
import re
from typing import Any, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models.breakdown import BreakdownRequest, MatchReport
from app.models.factory import Factory
from app.models.inventory import InventoryItem, InventorySpec
from app.services.geo_service import estimate_road_distance_and_transit
from app.services.matching.ranking import compute_recovery_metrics
from app.services.matching.taxonomy import CATEGORY_SCHEMAS


def _format_spec_val(num: Optional[float], text: Optional[str], unit: Optional[str]) -> str:
    if num is not None:
        clean_num = int(num) if float(num).is_integer() else round(num, 3)
        return f"{clean_num} {unit}".strip() if unit else str(clean_num)
    if text is not None:
        return f"{text} {unit}".strip() if unit else text
    return "—"


def _parse_ip_rating(val: Optional[str]) -> Optional[tuple[int, int]]:
    if not val:
        return None
    m = re.search(r"IP\s*(\d)(\d)", val.upper())
    if not m:
        return None
    return int(m.group(1)), int(m.group(2))


def _spec_rule_map(category_code: str) -> dict[str, str]:
    schema = CATEGORY_SCHEMAS.get(category_code, {})
    rules: dict[str, str] = {}
    for sp in schema.get("required_specs", []) + schema.get("optional_specs", []):
        rules[sp["key"]] = sp.get("rule", "exact_fit")
    return rules


def _substitutable_note(category_code: str, spec_key: str, req_val: str, cand_val: str) -> Optional[str]:
    schema = CATEGORY_SCHEMAS.get(category_code, {})
    pairs = schema.get("tolerance_rules", {}).get("substitutable_pairs", {}).get(spec_key, [])
    req_u = req_val.upper().strip()
    cand_u = cand_val.upper().strip()
    for a, b, note in pairs:
        if req_u == a and cand_u == b:
            return note
    return None


def evaluate_candidate(
    *,
    breakdown: BreakdownRequest,
    requester_factory: Factory,
    item: InventoryItem,
    distance_km: float,
    transit_mins: int,
) -> dict[str, Any]:
    """Deterministically evaluate a single candidate inventory item against breakdown specs."""
    cand_specs: dict[str, InventorySpec] = {s.spec_key: s for s in item.specs}
    rule_map = _spec_rule_map(breakdown.category_code)
    schema = CATEGORY_SCHEMAS.get(breakdown.category_code, {})
    exact_eps = float(schema.get("tolerance_rules", {}).get("exact_epsilon_mm", 0.05))

    matched_specs: list[dict[str, Any]] = []
    technical_differences: list[dict[str, Any]] = []
    missing_specs: list[dict[str, Any]] = []
    disqualifiers: list[str] = []
    checklist: list[str] = []

    hard_incompatible = False
    has_differences = False
    has_missing_mandatory = False
    spec_points = 0.0
    max_points = 0.0

    for req in breakdown.required_specs:
        key = req.spec_key
        rule = rule_map.get(key, "exact_fit")
        weight = 2.0 if req.is_mandatory else 1.0
        max_points += weight

        req_disp = _format_spec_val(req.spec_value_num, req.spec_value_text, req.unit_canonical)
        cand = cand_specs.get(key)

        if cand is None:
            missing_specs.append({
                "spec_key": key,
                "required_display": req_disp,
                "candidate_display": None,
                "status": "MISSING",
                "is_mandatory": req.is_mandatory,
                "impact_note": (
                    f"Mandatory specification '{key}' is not documented on supplier record; physical measurement/datasheet verification required."
                    if req.is_mandatory
                    else f"Optional specification '{key}' not provided."
                ),
            })
            if req.is_mandatory:
                has_missing_mandatory = True
                checklist.append(f"Measure/confirm '{key}' matches required {req_disp} before installation.")
                spec_points += weight * 0.35
            else:
                spec_points += weight * 0.70
            continue

        cand_disp = _format_spec_val(cand.spec_value_num, cand.spec_value_text, cand.unit_canonical)

        # 1. IP Rating directional check
        if rule == "ip_upgrade":
            req_ip = _parse_ip_rating(req.spec_value_text)
            cand_ip = _parse_ip_rating(cand.spec_value_text)
            if req_ip and cand_ip:
                if cand_ip == req_ip:
                    matched_specs.append({
                        "spec_key": key, "required_display": req_disp, "candidate_display": cand_disp,
                        "status": "MATCH", "is_mandatory": req.is_mandatory, "impact_note": "Exact IP rating match.",
                    })
                    spec_points += weight
                elif cand_ip[0] >= req_ip[0] and cand_ip[1] >= req_ip[1]:
                    matched_specs.append({
                        "spec_key": key, "required_display": req_disp, "candidate_display": cand_disp,
                        "status": "EXCEEDS_SPEC", "is_mandatory": req.is_mandatory,
                        "impact_note": f"Higher ingress protection ({cand_disp} >= {req_disp}); safe environmental upgrade.",
                    })
                    spec_points += weight
                else:
                    has_differences = True
                    technical_differences.append({
                        "spec_key": key, "required_display": req_disp, "candidate_display": cand_disp,
                        "status": "MISMATCH", "is_mandatory": req.is_mandatory,
                        "impact_note": f"Lower IP protection ({cand_disp} < {req_disp}); unsuitable for wet/dusty zone without shroud.",
                    })
                    if req.is_mandatory:
                        hard_incompatible = True
                        disqualifiers.append(f"{key}: {cand_disp} is below required {req_disp}")
                    checklist.append(f"Verify enclosure exposure allows {cand_disp} instead of {req_disp}.")
                continue

        # 2. Numeric comparison
        if req.spec_value_num is not None and cand.spec_value_num is not None:
            diff = abs(cand.spec_value_num - req.spec_value_num)
            rel_diff = diff / abs(req.spec_value_num) if req.spec_value_num != 0 else diff

            if rule == "min_upgrade":
                if abs(cand.spec_value_num - req.spec_value_num) <= 1e-6:
                    matched_specs.append({
                        "spec_key": key, "required_display": req_disp, "candidate_display": cand_disp,
                        "status": "MATCH", "is_mandatory": req.is_mandatory, "impact_note": "Exact rating match.",
                    })
                    spec_points += weight
                elif cand.spec_value_num > req.spec_value_num:
                    # For motor/VFD power, warn if significantly oversized (>50%)
                    if key == "power_kw" and rel_diff > 0.50:
                        has_differences = True
                        technical_differences.append({
                            "spec_key": key, "required_display": req_disp, "candidate_display": cand_disp,
                            "status": "DIFFERENCE_REVIEW", "is_mandatory": req.is_mandatory,
                            "impact_note": f"Significantly higher power ({cand_disp} vs {req_disp}); check VFD/breaker FLA & frame fit.",
                        })
                        checklist.append(f"Confirm electrical feeder & VFD sizing handles {cand_disp}.")
                        spec_points += weight * 0.70
                    else:
                        matched_specs.append({
                            "spec_key": key, "required_display": req_disp, "candidate_display": cand_disp,
                            "status": "EXCEEDS_SPEC", "is_mandatory": req.is_mandatory,
                            "impact_note": f"Exceeds minimum required rating ({cand_disp} >= {req_disp}).",
                        })
                        if key == "power_kw":
                            has_differences = True
                            checklist.append(f"Confirm motor starter overload relay adjusted for {cand_disp}.")
                            spec_points += weight * 0.92
                        else:
                            spec_points += weight
                else:
                    # Undersized
                    if rel_diff <= 0.10 and not req.is_mandatory:
                        has_differences = True
                        technical_differences.append({
                            "spec_key": key, "required_display": req_disp, "candidate_display": cand_disp,
                            "status": "DIFFERENCE_REVIEW", "is_mandatory": req.is_mandatory,
                            "impact_note": f"Slightly below target ({cand_disp} < {req_disp}); review duty cycle.",
                        })
                        checklist.append(f"Review operating load margin for {cand_disp} vs {req_disp}.")
                        spec_points += weight * 0.65
                    else:
                        technical_differences.append({
                            "spec_key": key, "required_display": req_disp, "candidate_display": cand_disp,
                            "status": "MISMATCH", "is_mandatory": req.is_mandatory,
                            "impact_note": f"Insufficient capacity ({cand_disp} < required {req_disp}).",
                        })
                        if req.is_mandatory:
                            hard_incompatible = True
                            disqualifiers.append(f"{key}: {cand_disp} below mandatory minimum {req_disp}")
                continue

            # Exact fit or tolerance fit
            tol_pct = req.tolerance_pct / 100.0 if req.tolerance_pct is not None else (
                0.05 if rule == "tolerance_5pct" else 0.0
            )
            eps = exact_eps if req.unit_canonical == "mm" else 1e-6
            if diff <= eps:
                matched_specs.append({
                    "spec_key": key, "required_display": req_disp, "candidate_display": cand_disp,
                    "status": "MATCH", "is_mandatory": req.is_mandatory, "impact_note": "Exact dimensional/electrical match.",
                })
                spec_points += weight
            elif tol_pct > 0 and rel_diff <= tol_pct:
                has_differences = True
                technical_differences.append({
                    "spec_key": key, "required_display": req_disp, "candidate_display": cand_disp,
                    "status": "WITHIN_TOLERANCE", "is_mandatory": req.is_mandatory,
                    "impact_note": f"Within {round(tol_pct * 100, 1)}% tolerance ({cand_disp} vs {req_disp}).",
                })
                checklist.append(f"Verify speed/tolerance delta ({cand_disp} vs {req_disp}) on driven load.")
                spec_points += weight * 0.90
            else:
                technical_differences.append({
                    "spec_key": key, "required_display": req_disp, "candidate_display": cand_disp,
                    "status": "MISMATCH", "is_mandatory": req.is_mandatory,
                    "impact_note": f"Incompatible value ({cand_disp} != {req_disp}).",
                })
                if req.is_mandatory:
                    hard_incompatible = True
                    disqualifiers.append(f"{key}: {cand_disp} does not match mandatory {req_disp}")
            continue

        # 3. Text / Interface comparison
        req_txt = (req.spec_value_text or req_disp).upper().strip()
        cand_txt = (cand.spec_value_text or cand_disp).upper().strip()
        if req_txt == cand_txt:
            matched_specs.append({
                "spec_key": key, "required_display": req_disp, "candidate_display": cand_disp,
                "status": "MATCH", "is_mandatory": req.is_mandatory, "impact_note": "Exact interface specification match.",
            })
            spec_points += weight
        else:
            sub_note = _substitutable_note(breakdown.category_code, key, req_txt, cand_txt)
            if sub_note:
                has_differences = True
                technical_differences.append({
                    "spec_key": key, "required_display": req_disp, "candidate_display": cand_disp,
                    "status": "DIFFERENCE_REVIEW", "is_mandatory": req.is_mandatory,
                    "impact_note": sub_note,
                })
                checklist.append(f"{key} differs ({cand_disp} vs {req_disp}): {sub_note}")
                spec_points += weight * 0.78
            else:
                technical_differences.append({
                    "spec_key": key, "required_display": req_disp, "candidate_display": cand_disp,
                    "status": "MISMATCH", "is_mandatory": req.is_mandatory,
                    "impact_note": f"Interface mismatch ({cand_disp} != {req_disp}).",
                })
                if req.is_mandatory:
                    hard_incompatible = True
                    disqualifiers.append(f"{key}: interface {cand_disp} incompatible with {req_disp}")

    # Stock, condition, and safety-stock flags
    stock_flags: list[str] = []
    if item.quantity_available < breakdown.quantity_needed:
        stock_flags.append(
            f"Partial quantity: supplier has {item.quantity_available} available vs {breakdown.quantity_needed} needed."
        )
    if item.is_critical_safety_stock:
        stock_flags.append("Marked as supplier critical safety stock — explicit release confirmation required.")
    if item.condition != "NEW":
        has_differences = True
        stock_flags.append(f"Condition is {item.condition} (not factory NEW).")
        checklist.append(f"Inspect test certificate / physical wear for {item.condition} part before commissioning.")

    # Compute compatibility score
    if max_points > 0:
        compat_score = round((spec_points / max_points) * 100.0, 1)
    else:
        compat_score = 80.0 if not hard_incompatible else 0.0

    mandatory_reqs = [r for r in breakdown.required_specs if r.is_mandatory]
    mandatory_total = len(mandatory_reqs)
    mandatory_matched = sum(
        1 for m in matched_specs if m.get("is_mandatory")
    )

    # Strict tier classification
    if hard_incompatible:
        match_tier = "INCOMPATIBLE"
        compat_score = min(compat_score, 45.0)
        requires_signoff = True
        classification_reason = (
            f"Rejected: fails {len(disqualifiers)} mandatory condition(s) — {disqualifiers[0]}"
            if disqualifiers
            else "Rejected: mandatory specification mismatch."
        )
    elif (
        not has_differences
        and not has_missing_mandatory
        and item.condition == "NEW"
        and compat_score >= 95.0
    ):
        match_tier = "EXACT_MATCH"
        requires_signoff = False
        classification_reason = (
            f"All {mandatory_matched}/{mandatory_total} mandatory specifications satisfied with NEW OEM-equivalent stock."
        )
    else:
        match_tier = "POTENTIAL_ALTERNATIVE"
        requires_signoff = True
        reasons = []
        if technical_differences:
            reasons.append(f"{len(technical_differences)} specification difference(s)")
        if missing_specs:
            reasons.append(f"{len(missing_specs)} unverified/missing spec(s)")
        if item.condition != "NEW":
            reasons.append(f"condition is {item.condition}")
        classification_reason = (
            "Engineering review required: " + ", ".join(reasons) + "."
            if reasons
            else "Engineering review required prior to reservation."
        )

    if item.quantity_available < breakdown.quantity_needed and match_tier == "EXACT_MATCH":
        stock_flags.append("Exact spec match, but partial quantity fulfillment only.")

    ranking = compute_recovery_metrics(
        breakdown=breakdown,
        supplier_factory=item.factory,
        item=item,
        distance_km=distance_km,
        transit_mins=transit_mins,
        compatibility_score=compat_score,
    )

    return {
        "match_tier": match_tier,
        "classification_reason": classification_reason,
        "mandatory_specs_matched": mandatory_matched,
        "mandatory_specs_total": mandatory_total,
        "compatibility_score": compat_score,
        "recovery_score": 0.0 if match_tier == "INCOMPATIBLE" else ranking["recovery_score"],
        "requires_engineering_signoff": requires_signoff,
        "matched_specs": matched_specs,
        "technical_differences": technical_differences,
        "missing_specs": missing_specs,
        "disqualifiers": disqualifiers,
        "stock_and_safety_flags": stock_flags,
        "verification_checklist": list(dict.fromkeys(checklist)),
        "recovery_projection": ranking["projection"],
    }


def run_deterministic_matching(db: Session, breakdown_id: int) -> dict[str, Any]:
    """Execute deterministic compatibility matching for a breakdown and persist MatchReports."""
    breakdown = db.scalar(
        select(BreakdownRequest)
        .options(joinedload(BreakdownRequest.required_specs), joinedload(BreakdownRequest.factory))
        .where(BreakdownRequest.id == breakdown_id)
    )
    if not breakdown:
        raise ValueError("Breakdown request not found")

    requester_factory = breakdown.factory

    # Fetch candidate items from verified (or simulated demo) external factories with shareable visibility & positive stock
    candidates = db.scalars(
        select(InventoryItem)
        .join(Factory, InventoryItem.factory_id == Factory.id)
        .options(joinedload(InventoryItem.specs), joinedload(InventoryItem.factory))
        .where(
            InventoryItem.factory_id != breakdown.factory_id,
            Factory.verification_status.in_(["VERIFIED", "SIMULATED_DEMO"]),
            InventoryItem.visibility_tier.in_(["CLUSTER_PARTNERS", "NETWORK_PUBLIC", "RFQ_ONLY"]),
            (InventoryItem.quantity_on_hand - InventoryItem.quantity_reserved) >= 1,
            InventoryItem.category_code == breakdown.category_code,
        )
    ).unique().all()

    exact_matches: list[dict[str, Any]] = []
    potential_alternatives: list[dict[str, Any]] = []
    incompatible_summary: list[dict[str, Any]] = []

    for item in candidates:
        dist_km, transit_mins = estimate_road_distance_and_transit(
            requester_factory.latitude,
            requester_factory.longitude,
            item.factory.latitude,
            item.factory.longitude,
        )
        if dist_km > breakdown.max_search_radius_km:
            continue

        eval_res = evaluate_candidate(
            breakdown=breakdown,
            requester_factory=requester_factory,
            item=item,
            distance_km=dist_km,
            transit_mins=transit_mins,
        )

        # Persist MatchReport snapshot
        report_payload = {
            "classification_reason": eval_res["classification_reason"],
            "mandatory_specs_matched": eval_res["mandatory_specs_matched"],
            "mandatory_specs_total": eval_res["mandatory_specs_total"],
            "matched_specs": eval_res["matched_specs"],
            "technical_differences": eval_res["technical_differences"],
            "missing_specs": eval_res["missing_specs"],
            "disqualifiers": eval_res["disqualifiers"],
            "stock_and_safety_flags": eval_res["stock_and_safety_flags"],
            "verification_checklist": eval_res["verification_checklist"],
            "recovery_projection": eval_res["recovery_projection"],
        }
        report = MatchReport(
            breakdown_id=breakdown.id,
            inventory_item_id=item.id,
            supplier_factory_id=item.factory_id,
            match_tier=eval_res["match_tier"],
            compatibility_score=eval_res["compatibility_score"],
            recovery_score=eval_res["recovery_score"],
            distance_km=dist_km,
            estimated_transit_mins=transit_mins,
            estimated_total_recovery_mins=eval_res["recovery_projection"]["total_recovery_mins"],
            estimated_downtime_saved=eval_res["recovery_projection"]["estimated_downtime_saved"],
            requires_engineering_signoff=eval_res["requires_engineering_signoff"],
            report_json=json.dumps(report_payload),
        )
        db.add(report)
        db.flush()

        candidate_out = {
            "report_id": report.id,
            "breakdown_id": breakdown.id,
            "inventory_item_id": item.id,
            "supplier_factory_id": item.factory_id,
            "supplier_factory_name": item.factory.name,
            "supplier_city": item.factory.city,
            "supplier_verification_status": item.factory.verification_status,
            "supplier_is_simulated": item.factory.is_simulated,
            "supplier_emergency_dispatch": item.factory.emergency_dispatch_available,
            "part_sku": item.sku,
            "part_name": item.part_name,
            "category_code": item.category_code,
            "manufacturer": item.manufacturer,
            "manufacturer_part_no": item.manufacturer_part_no,
            "condition": item.condition,
            "quantity_available": item.quantity_available,
            "quantity_needed": breakdown.quantity_needed,
            "is_critical_safety_stock": item.is_critical_safety_stock,
            "unit_price_estimate": item.unit_price_estimate,
            "currency": item.currency,
            "match_tier": eval_res["match_tier"],
            "classification_reason": eval_res["classification_reason"],
            "mandatory_specs_matched": eval_res["mandatory_specs_matched"],
            "mandatory_specs_total": eval_res["mandatory_specs_total"],
            "compatibility_score": eval_res["compatibility_score"],
            "recovery_score": eval_res["recovery_score"],
            "requires_engineering_signoff": eval_res["requires_engineering_signoff"],
            "spec_completeness_pct": item.spec_completeness_pct,
            "matched_specs": eval_res["matched_specs"],
            "technical_differences": eval_res["technical_differences"],
            "missing_specs": eval_res["missing_specs"],
            "disqualifiers": eval_res["disqualifiers"],
            "stock_and_safety_flags": eval_res["stock_and_safety_flags"],
            "verification_checklist": eval_res["verification_checklist"],
            "recovery_projection": eval_res["recovery_projection"],
            "generated_at": report.generated_at,
        }

        if eval_res["match_tier"] == "EXACT_MATCH":
            exact_matches.append(candidate_out)
        elif eval_res["match_tier"] == "POTENTIAL_ALTERNATIVE":
            if breakdown.allow_alternatives:
                potential_alternatives.append(candidate_out)
        else:
            incompatible_summary.append({
                "report_id": report.id,
                "part_sku": item.sku,
                "part_name": item.part_name,
                "supplier_factory_id": item.factory_id,
                "supplier_factory_name": item.factory.name,
                "distance_km": dist_km,
                "disqualifiers": eval_res["disqualifiers"],
            })

    if breakdown.status == "OPEN":
        breakdown.status = "MATCHING"

    db.commit()

    exact_matches.sort(key=lambda c: (-c["recovery_score"], c["recovery_projection"]["total_recovery_mins"]))
    potential_alternatives.sort(key=lambda c: (-c["recovery_score"], -c["compatibility_score"]))

    return {
        "breakdown_id": breakdown.id,
        "request_code": breakdown.request_code,
        "total_evaluated": len(exact_matches) + len(potential_alternatives) + len(incompatible_summary),
        "exact_matches": exact_matches,
        "potential_alternatives": potential_alternatives,
        "incompatible_summary": incompatible_summary,
        "methodology_note": (
            "Deterministic rule-based specification evaluation. Exact matches satisfy 100% of mandatory "
            "specifications with NEW condition. Potential alternatives isolate minor differences or missing "
            "documentation and enforce mandatory maintenance engineer sign-off before reservation."
        ),
    }
