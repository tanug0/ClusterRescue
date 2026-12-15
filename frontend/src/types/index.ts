export type UserRole =
  | "FACTORY_OPERATOR"
  | "MAINTENANCE_ENGINEER"
  | "SUPPLIER_MANAGER"
  | "PLATFORM_ADMIN";

export interface FactorySummary {
  id: number;
  name: string;
  registration_code: string;
  industry_sector: string;
  city: string;
  state: string;
  latitude: number;
  longitude: number;
  operating_hours: string;
  emergency_dispatch_available: boolean;
  default_downtime_cost_per_hr: number;
  currency: string;
  verification_status: string;
  selected_plan?: string;
  is_simulated: boolean;
}

export interface FactoryOut extends FactorySummary {
  address: string;
  contact_name: string;
  contact_phone: string;
  contact_email: string;
  created_at: string;
  public_inventory_count: number;
  total_available_units: number;
}

export interface User {
  id: number;
  factory_id: number | null;
  full_name: string;
  email: string;
  role: UserRole;
  is_active: boolean;
  created_at: string;
  factory: FactorySummary | null;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface SpecAttribute {
  id?: number;
  spec_key: string;
  spec_value_raw: string;
  spec_value_num?: number | null;
  spec_value_text?: string | null;
  unit_canonical?: string | null;
  is_normalized?: boolean;
}

export interface InventoryItem {
  id: number;
  factory_id: number;
  factory_name: string | null;
  factory_city: string | null;
  sku: string;
  part_name: string;
  category_code: string;
  manufacturer: string | null;
  manufacturer_part_no: string | null;
  condition: "NEW" | "REFURBISHED_TESTED" | "USED_SERVICEABLE";
  quantity_on_hand: number;
  quantity_reserved: number;
  quantity_available: number;
  unit_of_measure: string;
  unit_price_estimate: number | null;
  currency: string;
  visibility_tier: "PRIVATE_INTERNAL" | "RFQ_ONLY" | "CLUSTER_PARTNERS" | "NETWORK_PUBLIC";
  is_critical_safety_stock: boolean;
  handling_lead_time_mins: number;
  warehouse_zone: string | null;
  internal_notes: string | null;
  spec_completeness_pct: number;
  operational_state?: "AVAILABLE" | "LOW_STOCK" | "RESERVED" | "UNAVAILABLE" | "STALE";
  is_simulated: boolean;
  updated_at: string;
  specs: SpecAttribute[];
}

export interface UploadIssue {
  id: number;
  row_number: number;
  severity: "INFO_CLEANED" | "WARNING" | "ERROR";
  field_name: string;
  original_value: string | null;
  cleaned_value: string | null;
  message: string;
}

export interface StagedRowPreview {
  row_number: number;
  status: "VALID" | "CLEANED" | "ERROR";
  cleaned_data: Record<string, unknown>;
  specs: Array<{
    spec_key: string;
    spec_value_raw: string;
    spec_value_num: number | null;
    spec_value_text: string | null;
    unit_canonical: string | null;
  }>;
  issues: Array<{
    severity: string;
    field_name: string;
    original_value: string | null;
    cleaned_value: string | null;
    message: string;
  }>;
}

export interface UploadBatch {
  id: number;
  factory_id: number;
  filename: string;
  file_type: string;
  status: string;
  total_rows: number;
  valid_rows: number;
  cleaned_rows: number;
  error_rows: number;
  detected_columns: string[];
  column_mapping: Record<string, string>;
  preview_rows: StagedRowPreview[];
  issues: UploadIssue[];
  created_at: string;
  committed_at: string | null;
}

export interface RequiredSpecIn {
  spec_key: string;
  spec_value_raw: string;
  unit_canonical?: string | null;
  tolerance_pct?: number | null;
  is_mandatory: boolean;
}

export interface RequiredSpecOut {
  id: number;
  spec_key: string;
  spec_value_num: number | null;
  spec_value_text: string | null;
  unit_canonical: string | null;
  tolerance_pct: number | null;
  is_mandatory: boolean;
}

export interface BreakdownRequest {
  id: number;
  factory_id: number;
  factory_name: string | null;
  request_code: string;
  machine_name: string;
  machine_model: string | null;
  production_line: string | null;
  part_name_requested: string;
  category_code: string;
  manufacturer_part_no_preferred: string | null;
  quantity_needed: number;
  urgency: "CRITICAL_LINE_DOWN" | "HIGH_DEGRADED" | "PLANNED_MAINTENANCE";
  downtime_cost_per_hr: number;
  currency: string;
  max_search_radius_km: number;
  allow_alternatives: boolean;
  status: string;
  notes: string | null;
  breakdown_started_at: string;
  recovered_at: string | null;
  created_at: string;
  required_specs: RequiredSpecOut[];
}

export interface SpecComparisonRow {
  spec_key: string;
  required_display: string;
  candidate_display: string | null;
  status: string;
  is_mandatory: boolean;
  impact_note: string;
}

export interface RecoveryProjection {
  distance_km: number;
  confirm_estimate_mins: number;
  handling_mins: number;
  transit_mins: number;
  total_recovery_mins: number;
  oem_baseline_mins: number;
  hours_saved: number;
  estimated_downtime_saved: number;
  currency: string;
}

export interface MatchCandidate {
  report_id: number;
  breakdown_id: number;
  inventory_item_id: number;
  supplier_factory_id: number;
  supplier_factory_name: string;
  supplier_city: string;
  supplier_verification_status?: string;
  supplier_is_simulated: boolean;
  supplier_emergency_dispatch: boolean;
  part_sku: string;
  part_name: string;
  category_code?: string | null;
  manufacturer: string | null;
  manufacturer_part_no: string | null;
  condition: string;
  quantity_available: number;
  quantity_needed: number;
  is_critical_safety_stock: boolean;
  unit_price_estimate: number | null;
  currency: string;
  match_tier: "EXACT_MATCH" | "POTENTIAL_ALTERNATIVE" | "INCOMPATIBLE";
  classification_reason?: string;
  mandatory_specs_matched?: number;
  mandatory_specs_total?: number;
  compatibility_score: number;
  recovery_score: number;
  requires_engineering_signoff: boolean;
  spec_completeness_pct: number;
  matched_specs: SpecComparisonRow[];
  technical_differences: SpecComparisonRow[];
  missing_specs: SpecComparisonRow[];
  disqualifiers: string[];
  stock_and_safety_flags: string[];
  verification_checklist: string[];
  recovery_projection: RecoveryProjection;
  generated_at: string;
}

export interface MatchExecutionResponse {
  breakdown_id: number;
  request_code: string;
  total_evaluated: number;
  exact_matches: MatchCandidate[];
  potential_alternatives: MatchCandidate[];
  incompatible_summary: Array<{
    report_id: number;
    part_sku: string;
    part_name: string;
    supplier_factory_id?: number;
    supplier_factory_name: string;
    distance_km: number;
    disqualifiers: string[];
  }>;
  methodology_note: string;
}

export interface SourcingRequest {
  id: number;
  breakdown_id: number;
  breakdown_code: string | null;
  machine_name: string | null;
  part_name: string | null;
  requester_factory_id: number;
  requester_factory_name: string | null;
  supplier_factory_id: number;
  supplier_factory_name: string | null;
  supplier_verification_status?: string;
  supplier_is_simulated: boolean;
  inventory_item_id: number;
  part_sku: string | null;
  match_report_id: number | null;
  match_tier: string | null;
  compatibility_score: number | null;
  rfq_group_code?: string | null;
  urgency?: string;
  quantity_requested: number;
  status: string;
  requires_engineering_signoff: boolean;
  has_engineering_approval: boolean;
  hold_expires_at: string | null;
  pickup_or_courier: string;
  agreed_unit_price: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  quotations?: Array<{
    id: number;
    confirmed_quantity: number;
    unit_price: number;
    total_price: number;
    currency: string;
    estimated_dispatch_mins: number;
    valid_until: string;
    notes: string | null;
    status: string;
    created_at: string;
  }>;
  confirmations: Array<{
    id: number;
    physical_stock_verified: boolean;
    confirmed_quantity: number;
    confirmed_condition: string;
    ready_for_dispatch_mins: number;
    hold_valid_until: string;
    supplier_remarks: string | null;
    decision: string;
    created_at: string;
  }>;
  signoffs: Array<{
    id: number;
    decision: string;
    checklist_verified_json: string;
    justification_notes: string;
    created_at: string;
  }>;
  events: Array<{
    id: number;
    from_status: string | null;
    to_status: string;
    summary: string;
    created_at: string;
  }>;
}

export interface RecoveryDashboard {
  active_breakdowns: number;
  critical_line_down_count: number;
  open_rfqs_count: number;
  quotations_received_count: number;
  confirmed_supplier_responses_count: number;
  sourcing_in_progress_count: number;
  parts_reserved_or_in_transit_count: number;
  parts_currently_reserved_units: number;
  shared_inventory_records_count: number;
  completed_sourcing_transactions_count: number;
  recovered_breakdowns_count: number;
  average_supplier_response_mins: number | null;
  network_verified_factories: number;
  simulated_factories_count: number;
  shared_spare_units_available: number;
  recent_breakdowns: Array<{
    id: number;
    request_code: string;
    factory_name: string;
    factory_is_simulated: boolean;
    machine_name: string;
    part_name_requested: string;
    urgency: string;
    status: string;
    downtime_cost_per_hr: number;
    currency: string;
    viable_matches_count: number;
    breakdown_started_at: string;
    recovered_at: string | null;
  }>;
  funnel_counts: Record<string, number>;
}

export interface MapNode {
  factory_id: number;
  name: string;
  city: string;
  state: string;
  industry_sector: string;
  latitude: number;
  longitude: number;
  verification_status: string;
  is_simulated: boolean;
  emergency_dispatch_available: boolean;
  shared_parts_count: number;
  shared_units_available: number;
  active_breakdowns_count: number;
}

export interface MapCandidateArc {
  report_id: number;
  supplier_factory_id: number;
  supplier_name: string;
  from_lat: number;
  from_lng: number;
  to_lat: number;
  to_lng: number;
  match_tier: string;
  compatibility_score: number;
  recovery_score: number;
  distance_km: number;
  estimated_total_recovery_mins: number;
  part_name: string;
}

export interface NetworkMapData {
  nodes: MapNode[];
  candidate_arcs: MapCandidateArc[];
  selected_breakdown_id: number | null;
}

export interface CategorySchema {
  id: number;
  category_code: string;
  display_name: string;
  required_specs: Array<{ key: string; label: string; unit: string | null; type: string; rule: string }>;
  optional_specs: Array<{ key: string; label: string; unit: string | null; type: string; rule: string }>;
  tolerance_rules: Record<string, unknown>;
}

export interface AdminOverview {
  total_factories: number;
  verified_factories: number;
  pending_factories: number;
  simulated_factories: number;
  total_inventory_items: number;
  total_upload_batches: number;
  category_schemas: CategorySchema[];
  recent_audit_logs: Array<{
    id: number;
    actor_user_id: number | null;
    factory_id: number | null;
    action: string;
    entity_type: string;
    entity_id: string | null;
    details_json: string;
    created_at: string;
  }>;
}
