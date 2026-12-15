"""Pydantic v2 schemas for dashboard KPIs, map nodes, and platform administration."""

from datetime import datetime
from typing import Any, Optional

from pydantic import BaseModel, ConfigDict


class RecoveryDashboardOut(BaseModel):
    active_breakdowns: int
    critical_line_down_count: int
    open_rfqs_count: int
    quotations_received_count: int
    confirmed_supplier_responses_count: int
    sourcing_in_progress_count: int
    parts_reserved_or_in_transit_count: int
    parts_currently_reserved_units: int
    shared_inventory_records_count: int
    completed_sourcing_transactions_count: int
    recovered_breakdowns_count: int
    average_supplier_response_mins: Optional[float]
    network_verified_factories: int
    simulated_factories_count: int
    shared_spare_units_available: int
    recent_breakdowns: list[dict[str, Any]]
    funnel_counts: dict[str, int]


class MapNodeOut(BaseModel):
    factory_id: int
    name: str
    city: str
    state: str
    industry_sector: str
    latitude: float
    longitude: float
    verification_status: str
    is_simulated: bool
    emergency_dispatch_available: bool
    shared_parts_count: int
    shared_units_available: int
    active_breakdowns_count: int


class MapCandidateArcOut(BaseModel):
    report_id: int
    supplier_factory_id: int
    supplier_name: str
    from_lat: float
    from_lng: float
    to_lat: float
    to_lng: float
    match_tier: str
    compatibility_score: float
    recovery_score: float
    distance_km: float
    estimated_total_recovery_mins: int
    part_name: str


class NetworkMapOut(BaseModel):
    nodes: list[MapNodeOut]
    candidate_arcs: list[MapCandidateArcOut]
    selected_breakdown_id: Optional[int] = None


class CategorySchemaOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    category_code: str
    display_name: str
    required_specs: list[dict[str, Any]]
    optional_specs: list[dict[str, Any]]
    tolerance_rules: dict[str, Any]


class AuditLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    actor_user_id: Optional[int]
    factory_id: Optional[int]
    action: str
    entity_type: str
    entity_id: Optional[str]
    details_json: str
    created_at: datetime


class AdminOverviewOut(BaseModel):
    total_factories: int
    verified_factories: int
    pending_factories: int
    simulated_factories: int
    total_inventory_items: int
    total_upload_batches: int
    category_schemas: list[CategorySchemaOut]
    recent_audit_logs: list[AuditLogOut]
