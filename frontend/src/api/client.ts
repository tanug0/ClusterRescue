import type {
  AdminOverview,
  BreakdownRequest,
  CategorySchema,
  FactoryOut,
  InventoryItem,
  MatchCandidate,
  MatchExecutionResponse,
  NetworkMapData,
  RecoveryDashboard,
  RequiredSpecIn,
  SourcingRequest,
  TokenResponse,
  UploadBatch,
  User,
} from "../types";

const TOKEN_STORAGE_KEY = "clusterrescue_token";

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers);
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (!(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`/api/v1${path}`, { ...init, headers });
  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = { detail: text };
  }

  if (!res.ok) {
    const msg =
      typeof parsed === "object" && parsed && "detail" in parsed
        ? String((parsed as { detail: unknown }).detail)
        : `Request failed (${res.status})`;
    throw new ApiError(res.status, msg);
  }

  return parsed as T;
}

export const api = {
  // Auth
  login: (email: string, password: string) =>
    request<TokenResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  registerFactory: (payload: Record<string, unknown>) =>
    request<TokenResponse>("/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  me: () => request<User>("/auth/me"),

  // Factories
  listFactories: (includeSimulated = true) =>
    request<FactoryOut[]>(`/factories?include_simulated=${includeSimulated}`),
  updateFactory: (factoryId: number, payload: Record<string, unknown>) =>
    request<FactoryOut>(`/factories/${factoryId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  requestVerification: (factoryId: number) =>
    request<FactoryOut>(`/factories/${factoryId}/request-verification`, { method: "POST" }),
  selectPlan: (factoryId: number, selected_plan: "STARTER" | "GROWTH" | "ENTERPRISE") =>
    request<FactoryOut>(`/factories/${factoryId}/plan`, {
      method: "POST",
      body: JSON.stringify({ selected_plan }),
    }),

  // Inventory
  listInventory: (params: { scope?: string; category_code?: string; search?: string; include_simulated?: boolean }) => {
    const q = new URLSearchParams();
    if (params.scope) q.set("scope", params.scope);
    if (params.category_code) q.set("category_code", params.category_code);
    if (params.search) q.set("search", params.search);
    if (params.include_simulated !== undefined) q.set("include_simulated", String(params.include_simulated));
    return request<InventoryItem[]>(`/inventory?${q.toString()}`);
  },
  createInventoryItem: (payload: Record<string, unknown>) =>
    request<InventoryItem>("/inventory", { method: "POST", body: JSON.stringify(payload) }),
  updateInventoryItem: (itemId: number, payload: Record<string, unknown>) =>
    request<InventoryItem>(`/inventory/${itemId}`, { method: "PATCH", body: JSON.stringify(payload) }),
  deleteInventoryItem: (itemId: number) =>
    request<void>(`/inventory/${itemId}`, { method: "DELETE" }),

  // Uploads
  stageUpload: (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return request<UploadBatch>("/uploads/stage", { method: "POST", body: fd });
  },
  commitUpload: (batchId: number, skipErrorRows = true) =>
    request<UploadBatch>(`/uploads/${batchId}/commit`, {
      method: "POST",
      body: JSON.stringify({ skip_error_rows: skipErrorRows }),
    }),
  listUploads: () => request<UploadBatch[]>("/uploads"),

  // Breakdowns & Matching
  listBreakdowns: () => request<BreakdownRequest[]>("/breakdowns"),
  getBreakdown: (id: number) => request<BreakdownRequest>(`/breakdowns/${id}`),
  createBreakdown: (payload: Record<string, unknown>) =>
    request<BreakdownRequest>("/breakdowns", { method: "POST", body: JSON.stringify(payload) }),
  parseHint: (rawText: string) =>
    request<{
      suggested_category: string | null;
      suggested_mpn: string | null;
      suggested_specs: RequiredSpecIn[];
      confidence_note: string;
      requires_human_confirmation: boolean;
    }>("/breakdowns/parse-hint", { method: "POST", body: JSON.stringify({ raw_text: rawText }) }),
  runMatching: (breakdownId: number) =>
    request<MatchExecutionResponse>(`/breakdowns/${breakdownId}/match`, { method: "POST" }),
  getMatchReport: (reportId: number) => request<MatchCandidate>(`/match-reports/${reportId}`),

  // Sourcing, RFQs & Quotations
  createRfqBatch: (payload: {
    breakdown_id: number;
    match_report_ids: number[];
    quantity_requested: number;
    urgency: string;
    pickup_or_courier: string;
    notes?: string;
  }) => request<SourcingRequest[]>("/rfqs", { method: "POST", body: JSON.stringify(payload) }),
  compareQuotations: (breakdownId?: number) =>
    request<SourcingRequest[]>(
      breakdownId ? `/rfqs/compare?breakdown_id=${breakdownId}` : "/rfqs/compare"
    ),
  createSourcing: (payload: {
    breakdown_id: number;
    match_report_id: number;
    quantity_requested: number;
    pickup_or_courier: string;
    urgency?: string;
    mode?: "RFQ" | "DIRECT";
    notes?: string;
  }) => request<SourcingRequest>("/sourcing", { method: "POST", body: JSON.stringify(payload) }),
  listOutboundSourcing: () => request<SourcingRequest[]>("/sourcing/outbound"),
  listInboundSourcing: () => request<SourcingRequest[]>("/sourcing/inbound"),
  listTransactionHistory: () => request<SourcingRequest[]>("/sourcing/history"),
  quoteSourcing: (sourcingId: number, payload: Record<string, unknown>) =>
    request<SourcingRequest>(`/sourcing/${sourcingId}/quote`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  selectQuotation: (sourcingId: number) =>
    request<SourcingRequest>(`/sourcing/${sourcingId}/select-quotation`, { method: "POST" }),
  confirmSourcing: (sourcingId: number, payload: Record<string, unknown>) =>
    request<SourcingRequest>(`/sourcing/${sourcingId}/confirm`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  signoffSourcing: (sourcingId: number, payload: Record<string, unknown>) =>
    request<SourcingRequest>(`/sourcing/${sourcingId}/signoff`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  reserveSourcing: (sourcingId: number) =>
    request<SourcingRequest>(`/sourcing/${sourcingId}/reserve`, { method: "POST" }),
  dispatchSourcing: (sourcingId: number) =>
    request<SourcingRequest>(`/sourcing/${sourcingId}/dispatch`, { method: "POST" }),
  receiveSourcing: (sourcingId: number) =>
    request<SourcingRequest>(`/sourcing/${sourcingId}/receive`, { method: "POST" }),
  cancelSourcing: (sourcingId: number) =>
    request<SourcingRequest>(`/sourcing/${sourcingId}/cancel`, { method: "POST" }),

  // Dashboard, Map & Admin
  getDashboard: () => request<RecoveryDashboard>("/dashboard/recovery"),
  getNetworkMap: (breakdownId?: number | null, includeSimulated = true) => {
    const q = new URLSearchParams({ include_simulated: String(includeSimulated) });
    if (breakdownId) q.set("breakdown_id", String(breakdownId));
    return request<NetworkMapData>(`/network/map?${q.toString()}`);
  },
  getCategorySchemas: () => request<CategorySchema[]>("/admin/schemas"),
  getAdminOverview: () => request<AdminOverview>("/admin/overview"),
  verifyFactory: (factoryId: number, verificationStatus: string) =>
    request<{ factory_id: number; verification_status: string }>(`/admin/factories/${factoryId}/verify`, {
      method: "PATCH",
      body: JSON.stringify({ verification_status: verificationStatus }),
    }),
  resetSeed: () => request<Record<string, unknown>>("/admin/seed/reset", { method: "POST" }),
};
