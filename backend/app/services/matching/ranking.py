"""Recovery ranking methodology and transparent downtime-savings calculator."""

from app.config import get_settings
from app.models.breakdown import BreakdownRequest
from app.models.factory import Factory
from app.models.inventory import InventoryItem


def compute_recovery_metrics(
    *,
    breakdown: BreakdownRequest,
    supplier_factory: Factory,
    item: InventoryItem,
    distance_km: float,
    transit_mins: int,
    compatibility_score: float,
) -> dict:
    """
    Compute composite Recovery Score (0-100) and downtime-cost savings projection.

    Weights:
      0.45 * S_compat + 0.30 * S_speed + 0.15 * S_stock + 0.10 * S_readiness
    """
    settings = get_settings()

    confirm_estimate_mins = 15 if supplier_factory.emergency_dispatch_available else 45
    handling_mins = max(5, int(item.handling_lead_time_mins))
    total_recovery_mins = confirm_estimate_mins + handling_mins + transit_mins

    # Speed sub-score: linear decay across a 6-hour (360 min) window
    s_speed = max(0.0, 100.0 * (1.0 - (total_recovery_mins / 360.0)))

    # Stock fulfillment sub-score
    avail = item.quantity_available
    if avail >= breakdown.quantity_needed:
        s_stock = 75.0 if item.is_critical_safety_stock else 100.0
    else:
        s_stock = 40.0

    # Supplier readiness sub-score
    s_readiness = 50.0
    if supplier_factory.emergency_dispatch_available:
        s_readiness += 25.0
    if item.condition == "NEW":
        s_readiness += 15.0
    elif item.condition == "REFURBISHED_TESTED":
        s_readiness += 8.0
    s_readiness += min(10.0, item.spec_completeness_pct * 0.1)

    recovery_score = round(
        (0.45 * compatibility_score)
        + (0.30 * s_speed)
        + (0.15 * s_stock)
        + (0.10 * s_readiness),
        1,
    )

    oem_baseline_mins = settings.default_oem_lead_time_mins
    hours_saved = round(max(0.0, (oem_baseline_mins - total_recovery_mins) / 60.0), 1)
    downtime_saved = round(hours_saved * breakdown.downtime_cost_per_hr, 2)

    return {
        "recovery_score": recovery_score,
        "projection": {
            "distance_km": distance_km,
            "confirm_estimate_mins": confirm_estimate_mins,
            "handling_mins": handling_mins,
            "transit_mins": transit_mins,
            "total_recovery_mins": total_recovery_mins,
            "oem_baseline_mins": oem_baseline_mins,
            "hours_saved": hours_saved,
            "estimated_downtime_saved": downtime_saved,
            "currency": breakdown.currency,
        },
    }
