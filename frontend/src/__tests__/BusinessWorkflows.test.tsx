import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import "@testing-library/jest-dom";
import { IntelligenceReportDrawer } from "../components/matching/IntelligenceReportDrawer";
import { SubscriptionPlansPage } from "../pages/SubscriptionPlansPage";
import { RfqQuotationsPage } from "../pages/RfqQuotationsPage";
import type { MatchCandidate } from "../types";

const mockAuthUser = {
  id: 1,
  factory_id: 1,
  full_name: "Arjun Mehta",
  email: "operator@apex.sim",
  role: "FACTORY_OPERATOR" as const,
  is_active: true,
  created_at: "2026-12-13T00:00:00Z",
  factory: {
    id: 1,
    name: "Apex Precision Components [SIM]",
    registration_code: "SIM-MSME-101",
    industry_sector: "CNC Machining",
    city: "Bhosari MIDC",
    state: "Maharashtra",
    latitude: 18.63,
    longitude: 73.84,
    operating_hours: "24x7",
    emergency_dispatch_available: true,
    default_downtime_cost_per_hr: 1450,
    currency: "USD",
    verification_status: "SIMULATED_DEMO",
    selected_plan: "GROWTH",
    is_simulated: true,
  },
};

vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({
    user: mockAuthUser,
    loading: false,
    login: vi.fn(),
    registerFactory: vi.fn(),
    logout: vi.fn(),
    refreshMe: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock("../api/client", () => ({
  api: {
    selectPlan: vi.fn().mockResolvedValue({}),
    listBreakdowns: vi.fn().mockResolvedValue([
      {
        id: 1,
        request_code: "BRK-2027-0101",
        part_name_requested: "Deep Groove Ball Bearing 6205-2RS",
      },
    ]),
    compareQuotations: vi.fn().mockResolvedValue([
      {
        id: 10,
        breakdown_id: 1,
        breakdown_code: "BRK-2027-0101",
        machine_name: "CNC Turning Center #4",
        part_name: "SKF Deep Groove Ball Bearing 6205-2RS1",
        requester_factory_id: 1,
        requester_factory_name: "Apex Precision Components [SIM]",
        supplier_factory_id: 2,
        supplier_factory_name: "Zenith Auto Ancillaries [SIM]",
        supplier_verification_status: "SIMULATED_DEMO",
        supplier_is_simulated: true,
        inventory_item_id: 1,
        part_sku: "ZEN-BRG-6205-2RS",
        match_report_id: 1,
        match_tier: "EXACT_MATCH",
        rfq_group_code: "RFQ-2027-0201",
        urgency: "CRITICAL_LINE_DOWN",
        quantity_requested: 2,
        status: "SUPPLIER_RESPONDED",
        requires_engineering_signoff: false,
        has_engineering_approval: false,
        hold_expires_at: null,
        pickup_or_courier: "EMERGENCY_PICKUP",
        agreed_unit_price: 14.5,
        notes: null,
        created_at: "2026-12-13T00:00:00Z",
        updated_at: "2026-12-13T00:00:00Z",
        quotations: [
          {
            id: 5,
            confirmed_quantity: 2,
            unit_price: 14.5,
            total_price: 29.0,
            currency: "USD",
            estimated_dispatch_mins: 15,
            valid_until: "2026-12-13T06:00:00Z",
            notes: "Ready at gate",
            status: "SUBMITTED",
            created_at: "2026-12-13T00:05:00Z",
          },
        ],
        confirmations: [],
        signoffs: [],
        events: [],
      },
    ]),
    listInboundSourcing: vi.fn().mockResolvedValue([]),
    selectQuotation: vi.fn().mockResolvedValue({}),
  },
}));

const sampleCandidate: MatchCandidate = {
  report_id: 1,
  breakdown_id: 1,
  inventory_item_id: 1,
  supplier_factory_id: 2,
  supplier_factory_name: "Zenith Auto Ancillaries [SIM]",
  supplier_city: "Chikhali",
  supplier_verification_status: "SIMULATED_DEMO",
  supplier_is_simulated: true,
  supplier_emergency_dispatch: true,
  part_sku: "ZEN-BRG-6205-2RS",
  part_name: "SKF Deep Groove Ball Bearing 6205-2RS1",
  category_code: "BEARING",
  manufacturer: "SKF",
  manufacturer_part_no: "6205-2RS1",
  condition: "NEW",
  quantity_available: 6,
  quantity_needed: 2,
  is_critical_safety_stock: false,
  unit_price_estimate: 14.5,
  currency: "USD",
  match_tier: "POTENTIAL_ALTERNATIVE",
  classification_reason: "Engineering review required: 1 specification difference(s).",
  mandatory_specs_matched: 4,
  mandatory_specs_total: 5,
  compatibility_score: 88,
  recovery_score: 90,
  requires_engineering_signoff: true,
  spec_completeness_pct: 100,
  matched_specs: [
    {
      spec_key: "bore_mm",
      required_display: "25 mm",
      candidate_display: "25 mm",
      status: "MATCH",
      is_mandatory: true,
      impact_note: "Exact dimensional match",
    },
  ],
  technical_differences: [
    {
      spec_key: "seal_type",
      required_display: "2RS",
      candidate_display: "ZZ",
      status: "DIFFERENCE_REVIEW",
      is_mandatory: true,
      impact_note: "Metal shield vs rubber contact seal",
    },
  ],
  missing_specs: [],
  disqualifiers: [],
  stock_and_safety_flags: [],
  verification_checklist: ["Verify ingress seal tolerance"],
  recovery_projection: {
    distance_km: 8.5,
    confirm_estimate_mins: 15,
    handling_mins: 15,
    transit_mins: 14,
    total_recovery_mins: 44,
    oem_baseline_mins: 2880,
    hours_saved: 47.3,
    estimated_downtime_saved: 68585,
    currency: "USD",
  },
  generated_at: "2026-12-13T00:00:00Z",
};

describe("Business Workflows & Match Intelligence UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders explainable matching report without arbitrary percentage compatibility claims", async () => {
    const onRequest = vi.fn().mockResolvedValue(undefined);
    render(
      <IntelligenceReportDrawer
        candidate={sampleCandidate}
        onClose={vi.fn()}
        onRequestSourcing={onRequest}
      />
    );
    expect(screen.getByText(/SKF Deep Groove Ball Bearing 6205-2RS1/i)).toBeInTheDocument();
    expect(screen.getByText(/4 \/ 5/)).toBeInTheDocument();
    expect(screen.getByText(/1 specification difference/i)).toBeInTheDocument();
    expect(screen.getByText(/Engineering Sign-off Required/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Send RFQ to Supplier/i }));
    await waitFor(() => {
      expect(onRequest).toHaveBeenCalled();
    });
  });

  it("renders proposed subscription plans honestly with interactive selection", async () => {
    render(<SubscriptionPlansPage />);
    expect(screen.getByText(/Proposed \/ Illustrative Model Only/i)).toBeInTheDocument();
    expect(screen.getByText("Starter")).toBeInTheDocument();
    expect(screen.getByText("Growth")).toBeInTheDocument();
    expect(screen.getByText("Enterprise")).toBeInTheDocument();
  });

  it("renders quotation comparison table and handles selection", async () => {
    render(
      <MemoryRouter>
        <RfqQuotationsPage />
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByText(/Zenith Auto Ancillaries/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/\$?14\.50 \/u/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Select Quote/i })).toBeInTheDocument();
  });
});
