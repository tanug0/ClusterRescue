import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Crosshair,
  Eye,
  FileSearch,
  Layers,
  Lock,
  MapPin,
  PackageCheck,
  Plus,
  RotateCcw,
  Send,
  ShieldAlert,
  TrendingUp,
  XCircle,
} from "lucide-react";
import { api } from "../api/client";
import type {
  BreakdownRequest,
  FactoryOut,
  InventoryItem,
  MapNode,
  MatchCandidate,
  MatchExecutionResponse,
  RecoveryDashboard,
  SourcingRequest,
} from "../types";
import { MatchTierBadge, SimulatedBadge, StatusBadge } from "../components/ui/Badges";
import { IntelligenceReportDrawer } from "../components/matching/IntelligenceReportDrawer";
import type { CameraPreset } from "../components/three/ClusterDigitalTwin";

const ClusterDigitalTwin = lazy(() =>
  import("../components/three/ClusterDigitalTwin").then((m) => ({
    default: m.ClusterDigitalTwin,
  }))
);

export const DashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const [data, setData] = useState<RecoveryDashboard | null>(null);
  const [mapNodes, setMapNodes] = useState<MapNode[]>([]);
  const [factories, setFactories] = useState<FactoryOut[]>([]);
  const [breakdowns, setBreakdowns] = useState<BreakdownRequest[]>([]);
  const [networkInventory, setNetworkInventory] = useState<InventoryItem[]>([]);
  const [outboundSourcing, setOutboundSourcing] = useState<SourcingRequest[]>([]);

  const [selectedBreakdownId, setSelectedBreakdownId] = useState<number | null>(null);
  const [matchResult, setMatchResult] = useState<MatchExecutionResponse | null>(null);
  const [matchingBusy, setMatchingBusy] = useState(false);

  const [selectedFactoryId, setSelectedFactoryId] = useState<number | null>(null);
  const [selectedCandidate, setSelectedCandidate] = useState<MatchCandidate | null>(null);
  const [drawerCandidate, setDrawerCandidate] = useState<MatchCandidate | null>(null);
  const [panelTab, setPanelTab] = useState<"DISCOVERY" | "FACILITY">("DISCOVERY");
  const [tierFilter, setTierFilter] = useState<"ALL" | "EXACT" | "ALTERNATIVES">("ALL");
  const [showIncompatible, setShowIncompatible] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("overview");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const loadCore = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dash, netMap, facs, brks, inv, srcs] = await Promise.all([
        api.getDashboard(),
        api.getNetworkMap(null, true),
        api.listFactories(true),
        api.listBreakdowns(),
        api.listInventory({ scope: "all", include_simulated: true }),
        api.listOutboundSourcing(),
      ]);
      setData(dash);
      setMapNodes(netMap.nodes);
      setFactories(facs);
      setBreakdowns(brks);
      setNetworkInventory(inv);
      setOutboundSourcing(srcs);

      const defaultBrk =
        brks.find((b) => b.status !== "RECOVERED" && b.status !== "CANCELLED") || brks[0] || null;
      if (defaultBrk) {
        setSelectedBreakdownId((prev) => prev ?? defaultBrk.id);
        setSelectedFactoryId((prev) => prev ?? defaultBrk.factory_id);
      } else if (netMap.nodes[0]) {
        setSelectedFactoryId((prev) => prev ?? netMap.nodes[0].factory_id);
        setPanelTab("FACILITY");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load dashboard");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCore();
  }, [loadCore]);

  const selectedBreakdown = useMemo(
    () => breakdowns.find((b) => b.id === selectedBreakdownId) || null,
    [breakdowns, selectedBreakdownId]
  );

  useEffect(() => {
    if (!selectedBreakdownId) {
      setMatchResult(null);
      return;
    }
    let cancelled = false;
    setMatchingBusy(true);
    api
      .runMatching(selectedBreakdownId)
      .then((res) => {
        if (cancelled) return;
        setMatchResult(res);
        const firstViable = res.exact_matches[0] || res.potential_alternatives[0] || null;
        setSelectedCandidate(firstViable);
      })
      .catch(() => {
        if (!cancelled) setMatchResult(null);
      })
      .finally(() => {
        if (!cancelled) setMatchingBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedBreakdownId]);

  const sourcingStatusBySupplier = useMemo(() => {
    const map: Record<number, string> = {};
    if (!selectedBreakdownId) return map;
    for (const s of outboundSourcing) {
      if (s.breakdown_id === selectedBreakdownId && s.status !== "CANCELLED" && s.status !== "DECLINED") {
        map[s.supplier_factory_id] = s.status;
      }
    }
    return map;
  }, [outboundSourcing, selectedBreakdownId]);

  const visibleExact = useMemo(
    () => (tierFilter === "ALTERNATIVES" ? [] : matchResult?.exact_matches || []),
    [matchResult, tierFilter]
  );
  const visibleAlts = useMemo(
    () => (tierFilter === "EXACT" ? [] : matchResult?.potential_alternatives || []),
    [matchResult, tierFilter]
  );

  const selectedFactory = useMemo(
    () => factories.find((f) => f.id === selectedFactoryId) || null,
    [factories, selectedFactoryId]
  );
  const selectedFactoryNode = useMemo(
    () => mapNodes.find((n) => n.factory_id === selectedFactoryId) || null,
    [mapNodes, selectedFactoryId]
  );
  const selectedFactorySpares = useMemo(
    () => networkInventory.filter((i) => i.factory_id === selectedFactoryId),
    [networkInventory, selectedFactoryId]
  );

  const handleSelectFactoryIn3D = (factoryId: number) => {
    setSelectedFactoryId(factoryId);
    setPanelTab("FACILITY");
  };

  const handleSelectCandidateByFactory = (factoryId: number) => {
    const match =
      matchResult?.exact_matches.find((c) => c.supplier_factory_id === factoryId) ||
      matchResult?.potential_alternatives.find((c) => c.supplier_factory_id === factoryId) ||
      null;
    if (match) {
      setSelectedCandidate(match);
      setPanelTab("DISCOVERY");
    }
  };

  const handleRequestSourcingFromDrawer = async (
    candidate: MatchCandidate,
    quantity: number,
    pickupMode: string,
    notes: string,
    mode: "RFQ" | "DIRECT" = "RFQ"
  ) => {
    if (!selectedBreakdownId) return;
    await api.createSourcing({
      breakdown_id: selectedBreakdownId,
      match_report_id: candidate.report_id,
      quantity_requested: quantity,
      pickup_or_courier: pickupMode,
      urgency: selectedBreakdown?.urgency,
      mode,
      notes: notes || undefined,
    });
    const updatedSrc = await api.listOutboundSourcing();
    setOutboundSourcing(updatedSrc);
    setBanner(
      `${mode === "RFQ" ? "RFQ" : "Availability request"} sent to ${candidate.supplier_factory_name}.`
    );
  };

  if (loading) {
    return <div className="py-12 text-center text-sm text-slate-400">Loading recovery command center...</div>;
  }
  if (error || !data) {
    return (
      <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
        {error || "Unable to load recovery dashboard"}
      </div>
    );
  }

  const funnelStages = [
    { key: "OPEN", label: "Open" },
    { key: "MATCHING", label: "Matched" },
    { key: "SOURCING_IN_PROGRESS", label: "RFQ / Confirming" },
    { key: "PART_RESERVED", label: "Reserved" },
    { key: "IN_TRANSIT", label: "In Transit" },
    { key: "RECOVERED", label: "Recovered" },
  ];

  return (
    <div className="space-y-6">
      {/* Header & Primary Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            Downtime Recovery Command Center
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            3D industrial cluster digital twin connected to deterministic part matching, supplier RFQs, and database-backed stock holds.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Link
            to="/rfqs"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-navy-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-slate-600 hover:text-white transition"
          >
            <Send className="h-3.5 w-3.5 text-electric-400" />
            RFQs & Quotations
          </Link>
          <Link
            to="/breakdowns"
            className="inline-flex items-center gap-2 rounded-lg bg-electric-600 px-4 py-2 text-xs font-semibold text-white hover:bg-electric-500 transition"
          >
            <Plus className="h-4 w-4" />
            Report Breakdown
          </Link>
        </div>
      </div>

      {banner && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-3 text-xs text-emerald-200">
          <span>{banner}</span>
          <button
            onClick={() => navigate("/rfqs")}
            className="font-semibold underline hover:text-white"
          >
            Open RFQ & Sourcing Hub →
          </button>
        </div>
      )}

      {/* 3D Industrial Cluster Digital Twin + Contextual Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* 3D Cluster Viewport */}
        <div className="xl:col-span-8 rounded-2xl border border-slate-800 bg-navy-900 overflow-hidden flex flex-col">
          {/* Top Control Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-navy-950/80 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                <Layers className="h-4 w-4 text-electric-400" />
                3D Cluster Digital Twin
              </span>
              {breakdowns.length > 0 && (
                <select
                  aria-label="Select breakdown scenario"
                  value={selectedBreakdownId ?? ""}
                  onChange={(e) => {
                    const nextId = e.target.value ? Number(e.target.value) : null;
                    setSelectedBreakdownId(nextId);
                    setPanelTab("DISCOVERY");
                  }}
                  className="rounded-lg border border-slate-700 bg-navy-900 px-2.5 py-1.5 font-mono text-xs text-white focus:border-electric-500 focus:outline-none"
                >
                  {breakdowns.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.request_code} · {b.part_name_requested} ({b.status})
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCameraPreset("overview")}
                className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                  cameraPreset === "overview"
                    ? "border-electric-500/50 bg-electric-600/20 text-electric-300"
                    : "border-slate-700 text-slate-300 hover:text-white"
                }`}
              >
                <RotateCcw className="h-3 w-3" /> Overview
              </button>
              {selectedBreakdown && (
                <button
                  type="button"
                  onClick={() => setCameraPreset("focus_affected")}
                  className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                    cameraPreset === "focus_affected"
                      ? "border-rose-500/50 bg-rose-500/20 text-rose-300"
                      : "border-slate-700 text-slate-300 hover:text-white"
                  }`}
                >
                  <Crosshair className="h-3 w-3" /> Focus Affected
                </button>
              )}
              {selectedFactoryId && (
                <button
                  type="button"
                  onClick={() => setCameraPreset("focus_selected")}
                  className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                    cameraPreset === "focus_selected"
                      ? "border-electric-500/50 bg-electric-600/20 text-electric-300"
                      : "border-slate-700 text-slate-300 hover:text-white"
                  }`}
                >
                  <Building2 className="h-3 w-3" /> Focus Selected
                </button>
              )}
              <button
                type="button"
                onClick={() => setCameraPreset("top_down")}
                className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                  cameraPreset === "top_down"
                    ? "border-electric-500/50 bg-electric-600/20 text-electric-300"
                    : "border-slate-700 text-slate-300 hover:text-white"
                }`}
              >
                <Eye className="h-3 w-3" /> Top Plan
              </button>
            </div>
          </div>

          {/* 3D Canvas */}
          <div className="relative flex-1 min-h-[480px]">
            <Suspense
              fallback={
                <div className="flex h-[480px] items-center justify-center bg-[#060a12] text-sm text-slate-400">
                  Initializing 3D Industrial Cluster Digital Twin...
                </div>
              }
            >
              <ClusterDigitalTwin
                nodes={mapNodes}
                selectedBreakdown={selectedBreakdown}
                selectedFactoryId={selectedFactoryId}
                selectedCandidate={selectedCandidate}
                exactMatches={visibleExact}
                potentialAlternatives={visibleAlts}
                incompatibleFactories={matchResult?.incompatible_summary || []}
                showIncompatible={showIncompatible}
                sourcingStatusBySupplier={sourcingStatusBySupplier}
                cameraPreset={cameraPreset}
                onSelectFactory={handleSelectFactoryIn3D}
                onSelectCandidateByFactory={handleSelectCandidateByFactory}
              />
            </Suspense>
          </div>

          {/* 3D Legend & Tier Filter Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 bg-navy-950/90 px-4 py-2.5 text-[11px] text-slate-400">
            <div className="flex flex-wrap items-center gap-4">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> Red: Breakdown
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Green: Exact Match
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Amber: Alt (Eng. Review)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-slate-500" /> Grey: Incompatible
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-cyan-400" /> Cyan: Confirmed Route
              </span>
            </div>
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-300">
              <input
                type="checkbox"
                checked={showIncompatible}
                onChange={(e) => setShowIncompatible(e.target.checked)}
                className="rounded border-slate-600 bg-navy-900"
              />
              Show Incompatible Nodes
            </label>
          </div>
        </div>

        {/* Right Contextual Inspection Panel */}
        <div className="xl:col-span-4 rounded-2xl border border-slate-800 bg-navy-900 flex flex-col max-h-[595px]">
          <div className="grid grid-cols-2 border-b border-slate-800">
            <button
              type="button"
              onClick={() => setPanelTab("DISCOVERY")}
              className={`py-3 text-xs font-semibold transition border-b-2 ${
                panelTab === "DISCOVERY"
                  ? "border-electric-500 text-white bg-navy-950/50"
                  : "border-transparent text-slate-400 hover:text-white"
              }`}
            >
              Recovery Discovery
            </button>
            <button
              type="button"
              onClick={() => setPanelTab("FACILITY")}
              className={`py-3 text-xs font-semibold transition border-b-2 ${
                panelTab === "FACILITY"
                  ? "border-electric-500 text-white bg-navy-950/50"
                  : "border-transparent text-slate-400 hover:text-white"
              }`}
            >
              Facility Inspector
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {panelTab === "DISCOVERY" ? (
              selectedBreakdown ? (
                <>
                  <div className="rounded-xl border border-slate-800 bg-navy-950/80 p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-electric-400">
                        {selectedBreakdown.request_code}
                      </span>
                      <StatusBadge status={selectedBreakdown.status} />
                    </div>
                    <div className="text-sm font-bold text-white">{selectedBreakdown.machine_name}</div>
                    <div className="text-xs text-slate-300">
                      Needs: <span className="font-semibold text-white">{selectedBreakdown.quantity_needed}x {selectedBreakdown.part_name_requested}</span>
                    </div>
                    <div className="flex items-center justify-between pt-1 font-mono text-[11px]">
                      <StatusBadge status={selectedBreakdown.urgency} />
                      <span className="text-amber-300 font-semibold">
                        {selectedBreakdown.currency} {selectedBreakdown.downtime_cost_per_hr.toLocaleString()}/hr
                      </span>
                    </div>
                  </div>

                  {matchResult && (
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => setTierFilter("ALL")}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                          tierFilter === "ALL"
                            ? "bg-electric-600 text-white"
                            : "bg-navy-950 text-slate-400 border border-slate-800"
                        }`}
                      >
                        All Viable ({matchResult.exact_matches.length + matchResult.potential_alternatives.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setTierFilter("EXACT")}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                          tierFilter === "EXACT"
                            ? "bg-emerald-600/25 text-emerald-300 border border-emerald-500/50"
                            : "bg-navy-950 text-slate-400 border border-slate-800"
                        }`}
                      >
                        Exact ({matchResult.exact_matches.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setTierFilter("ALTERNATIVES")}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                          tierFilter === "ALTERNATIVES"
                            ? "bg-amber-500/25 text-amber-300 border border-amber-500/50"
                            : "bg-navy-950 text-slate-400 border border-slate-800"
                        }`}
                      >
                        Alternatives ({matchResult.potential_alternatives.length})
                      </button>
                    </div>
                  )}

                  {matchingBusy ? (
                    <div className="py-6 text-center text-xs text-slate-400">
                      Running deterministic specification matching...
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {[...visibleExact, ...visibleAlts].map((c) => {
                        const isSel = selectedCandidate?.report_id === c.report_id;
                        const srcStatus = sourcingStatusBySupplier[c.supplier_factory_id];
                        const mandMatched =
                          c.mandatory_specs_matched ?? c.matched_specs.filter((s) => s.is_mandatory).length;
                        const mandTotal =
                          c.mandatory_specs_total ??
                          mandMatched +
                            c.missing_specs.filter((s) => s.is_mandatory).length +
                            c.technical_differences.filter((s) => s.is_mandatory).length;

                        return (
                          <div
                            key={c.report_id}
                            onClick={() => setSelectedCandidate(c)}
                            className={`cursor-pointer rounded-xl border p-3 transition ${
                              isSel
                                ? "border-electric-500 bg-electric-600/10"
                                : "border-slate-800 bg-navy-950/60 hover:border-slate-700"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <MatchTierBadge tier={c.match_tier} />
                              <span className="font-mono text-[11px] font-bold text-slate-200">
                                {mandMatched}/{mandTotal} mandatory
                              </span>
                            </div>

                            <div className="mt-2 flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-white truncate">
                                {c.supplier_factory_name}
                              </span>
                              {c.supplier_is_simulated && <SimulatedBadge />}
                            </div>

                            {c.classification_reason && (
                              <p className="mt-1 text-[11px] text-slate-400 leading-snug">
                                {c.classification_reason}
                              </p>
                            )}

                            <div className="mt-1.5 flex flex-wrap gap-2 font-mono text-[10px] text-slate-400">
                              <span>{c.recovery_projection.distance_km} km</span>
                              <span>·</span>
                              <span>Est. {c.recovery_projection.total_recovery_mins}m</span>
                              <span>·</span>
                              <span className="text-emerald-400">{c.quantity_available} avail</span>
                            </div>

                            {c.requires_engineering_signoff && (
                              <div className="mt-1.5 flex items-center gap-1 text-[10px] text-amber-300">
                                <ShieldAlert className="h-3 w-3 shrink-0" />
                                <span>Engineering approval required before reservation</span>
                              </div>
                            )}

                            <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-800/80 pt-2">
                              <span className="font-mono text-[10px] text-slate-400">
                                Status:{" "}
                                <strong className={srcStatus ? "text-cyan-300" : "text-slate-300"}>
                                  {srcStatus ? srcStatus.replace(/_/g, " ") : "UNCONFIRMED"}
                                </strong>
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDrawerCandidate(c);
                                }}
                                className="inline-flex items-center gap-1 rounded bg-electric-600/20 border border-electric-500/40 px-2 py-1 text-[10px] font-semibold text-electric-300 hover:bg-electric-600/35"
                              >
                                <FileSearch className="h-3 w-3" />
                                3D Part & RFQ
                              </button>
                            </div>
                          </div>
                        );
                      })}

                      {matchResult && matchResult.incompatible_summary.length > 0 && (
                        <div className="rounded-xl border border-slate-700 bg-navy-950/80 p-3 space-y-1.5">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
                            <XCircle className="h-3.5 w-3.5 text-rose-400" />
                            Incompatible / Excluded ({matchResult.incompatible_summary.length})
                          </div>
                          {matchResult.incompatible_summary.map((inc) => (
                            <div key={inc.report_id} className="text-[11px] text-slate-400">
                              <span className="font-mono text-slate-300">{inc.part_sku}</span>:{" "}
                              <span className="text-rose-300">{inc.disqualifiers[0]}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <Link
                    to={`/breakdowns/${selectedBreakdown.id}`}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-navy-950 py-2 text-xs font-semibold text-slate-200 hover:border-electric-500/50 hover:text-white transition"
                  >
                    Open Full Match Workspace <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </>
              ) : (
                <div className="py-8 text-center text-xs text-slate-400 space-y-2">
                  <AlertTriangle className="h-6 w-6 text-slate-500 mx-auto" />
                  <div>No breakdown selected for this facility. Click any 3D factory campus to inspect its shared spares.</div>
                </div>
              )
            ) : selectedFactory ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-slate-800 bg-navy-950/80 p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-electric-400">
                      <Building2 className="h-3.5 w-3.5" />
                      {selectedFactory.registration_code}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <StatusBadge status={selectedFactory.verification_status} />
                      {selectedFactory.is_simulated && <SimulatedBadge />}
                    </div>
                  </div>
                  <h3 className="text-sm font-bold text-white">{selectedFactory.name}</h3>
                  <div className="text-xs text-slate-400">{selectedFactory.industry_sector}</div>
                  <div className="flex items-center gap-1.5 text-xs text-slate-300">
                    <MapPin className="h-3.5 w-3.5 text-electric-400" />
                    {selectedFactory.city}, {selectedFactory.state}
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-2 font-mono text-[11px]">
                    <div className="rounded bg-navy-900 p-2 border border-slate-800">
                      <div className="text-slate-500">Shared Units</div>
                      <div className="text-emerald-400 font-bold">
                        {selectedFactoryNode?.shared_units_available ?? selectedFactory.total_available_units}
                      </div>
                    </div>
                    <div className="rounded bg-navy-900 p-2 border border-slate-800">
                      <div className="text-slate-500">Dispatch</div>
                      <div className="text-slate-200">
                        {selectedFactory.emergency_dispatch_available ? "Emergency Ready" : "Standard"}
                      </div>
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-400 pt-1">
                    Hours: {selectedFactory.operating_hours} · Coords:{" "}
                    <span className="font-mono">
                      {selectedFactory.latitude.toFixed(3)}, {selectedFactory.longitude.toFixed(3)}
                    </span>
                  </div>
                </div>

                <div>
                  <div className="text-xs font-semibold text-slate-300 mb-2">
                    Visible Spare-Part Inventory ({selectedFactorySpares.length})
                  </div>
                  <div className="space-y-2">
                    {selectedFactorySpares.length === 0 ? (
                      <div className="text-xs text-slate-500">No shared parts visible from this facility.</div>
                    ) : (
                      selectedFactorySpares.slice(0, 6).map((item) => (
                        <div
                          key={item.id}
                          className="rounded-lg border border-slate-800 bg-navy-950/60 p-2.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-slate-200 truncate">{item.part_name}</span>
                            <span className="font-mono text-emerald-400 shrink-0">
                              {item.quantity_available} {item.unit_of_measure}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-slate-500">
                            <span>{item.sku} · {item.category_code}</span>
                            <StatusBadge status={item.operational_state || "AVAILABLE"} />
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="py-8 text-center text-xs text-slate-400">
                Click any factory building in the 3D Cluster Twin to inspect its profile and inventory.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Honest DB-Derived Business Operations KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-800 bg-navy-900 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Active Breakdowns</span>
            <AlertOctagon className="h-4 w-4 text-rose-400" />
          </div>
          <div className="mt-2 font-mono text-3xl font-bold text-white tabular-nums">
            {data.active_breakdowns}
          </div>
          <div className="mt-1 text-xs text-rose-300">
            {data.critical_line_down_count} critical line-down · {data.recovered_breakdowns_count} recovered
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-navy-900 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Open RFQs & Quotations</span>
            <ClipboardCheck className="h-4 w-4 text-electric-400" />
          </div>
          <div className="mt-2 font-mono text-3xl font-bold text-white tabular-nums">
            {data.open_rfqs_count}
          </div>
          <div className="mt-1 text-xs text-slate-400 tabular-nums">
            {data.quotations_received_count} quote(s) · {data.confirmed_supplier_responses_count} confirmed
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-navy-900 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Reserved & Shared Inventory</span>
            <Lock className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2 font-mono text-3xl font-bold text-white tabular-nums">
            {data.parts_currently_reserved_units} <span className="text-sm font-normal text-slate-400">held</span>
          </div>
          <div className="mt-1 text-xs text-slate-400 tabular-nums">
            {data.shared_inventory_records_count} shared SKUs ({data.shared_spare_units_available} units)
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-navy-900 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Completed Transactions</span>
            <Clock className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 font-mono text-3xl font-bold text-emerald-400 tabular-nums">
            {data.completed_sourcing_transactions_count}
          </div>
          <div className="mt-1 text-xs text-slate-400 tabular-nums">
            Avg supplier response:{" "}
            {data.average_supplier_response_mins !== null
              ? `${data.average_supplier_response_mins} min`
              : "Insufficient data"}
          </div>
        </div>
      </div>

      {/* Recovery Pipeline */}
      <div className="rounded-xl border border-slate-800 bg-navy-900 p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <TrendingUp className="h-4 w-4 text-electric-400" />
            Breakdown-to-Recovery Pipeline (Database Counts)
          </div>
          <div className="flex items-center gap-3 text-xs text-slate-400">
            <span>{data.sourcing_in_progress_count} in RFQ/confirmation</span>
            <span>·</span>
            <span>{data.parts_reserved_or_in_transit_count} reserved / in transit</span>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {funnelStages.map((stage) => (
            <div
              key={stage.key}
              className="rounded-lg border border-slate-800 bg-navy-950/70 p-3 text-center"
            >
              <div className="font-mono text-xl font-bold text-white tabular-nums">
                {data.funnel_counts[stage.key] ?? 0}
              </div>
              <div className="mt-1 text-[11px] font-medium text-slate-400">{stage.label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Breakdown Incidents Table */}
      <div className="rounded-xl border border-slate-800 bg-navy-900 overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Activity className="h-4 w-4 text-electric-400" />
            Breakdown Incidents & Recovery Status
          </div>
          <Link to="/breakdowns" className="text-xs font-medium text-electric-400 hover:text-electric-300">
            View all requests →
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-navy-950/80 text-slate-400 font-mono uppercase">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Machine & Part Needed</th>
                <th className="px-4 py-3">Facility</th>
                <th className="px-4 py-3">Urgency</th>
                <th className="px-4 py-3">Bleed / Hr</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {data.recent_breakdowns.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    No breakdown requests recorded for this facility yet.
                  </td>
                </tr>
              ) : (
                data.recent_breakdowns.map((b) => (
                  <tr key={b.id} className="hover:bg-navy-800/40 transition">
                    <td className="px-4 py-3 font-mono font-semibold text-electric-400">
                      {b.request_code}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-100">{b.machine_name}</div>
                      <div className="text-slate-400">{b.part_name_requested}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <span className="text-slate-200">{b.factory_name}</span>
                        {b.factory_is_simulated && <SimulatedBadge />}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={b.urgency} />
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-200 tabular-nums">
                      {b.currency} {b.downtime_cost_per_hr.toLocaleString()}/h
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={b.status} />
                    </td>
                    <td className="px-4 py-3 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedBreakdownId(b.id);
                          setPanelTab("DISCOVERY");
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-navy-950 px-2.5 py-1 font-medium text-slate-200 hover:border-electric-500/50 hover:text-white transition"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                        Focus 3D
                      </button>
                      <Link
                        to={`/breakdowns/${b.id}`}
                        className="inline-flex items-center gap-1 rounded-md border border-electric-500/40 bg-electric-600/15 px-2.5 py-1 font-medium text-electric-300 hover:bg-electric-600/25 transition"
                      >
                        <PackageCheck className="h-3.5 w-3.5" />
                        Inspect / Match
                        <ArrowRight className="h-3 w-3" />
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Match Intelligence Drawer with 3D Component Inspection */}
      <IntelligenceReportDrawer
        candidate={drawerCandidate}
        onClose={() => setDrawerCandidate(null)}
        onRequestSourcing={handleRequestSourcingFromDrawer}
      />
    </div>
  );
};
