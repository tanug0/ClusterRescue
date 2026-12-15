import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  FileSearch,
  MapPin,
  RefreshCw,
  Send,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { api } from "../api/client";
import type { BreakdownRequest, MatchCandidate, MatchExecutionResponse } from "../types";
import { MatchTierBadge, SimulatedBadge, StatusBadge } from "../components/ui/Badges";
import { IntelligenceReportDrawer } from "../components/matching/IntelligenceReportDrawer";

export const BreakdownDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const breakdownId = Number(id);

  const [breakdown, setBreakdown] = useState<BreakdownRequest | null>(null);
  const [matchRes, setMatchRes] = useState<MatchExecutionResponse | null>(null);
  const [activeTab, setActiveTab] = useState<"EXACT" | "ALTERNATIVES" | "INCOMPATIBLE">("EXACT");
  const [selectedReportIds, setSelectedReportIds] = useState<number[]>([]);
  const [selectedCandidate, setSelectedCandidate] = useState<MatchCandidate | null>(null);
  const [loading, setLoading] = useState(true);
  const [runningMatch, setRunningMatch] = useState(false);
  const [sendingBatch, setSendingBatch] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const loadAndMatch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const brk = await api.getBreakdown(breakdownId);
      setBreakdown(brk);
      const m = await api.runMatching(breakdownId);
      setMatchRes(m);
      if (m.exact_matches.length === 0 && m.potential_alternatives.length > 0) {
        setActiveTab("ALTERNATIVES");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load breakdown matching");
    } finally {
      setLoading(false);
    }
  }, [breakdownId]);

  useEffect(() => {
    void loadAndMatch();
  }, [loadAndMatch]);

  const handleRerunMatch = async () => {
    setRunningMatch(true);
    try {
      const m = await api.runMatching(breakdownId);
      setMatchRes(m);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Matching failed");
    } finally {
      setRunningMatch(false);
    }
  };

  const toggleReportSelect = (reportId: number) => {
    setSelectedReportIds((prev) =>
      prev.includes(reportId) ? prev.filter((x) => x !== reportId) : [...prev, reportId]
    );
  };

  const handleSendBatchRfq = async () => {
    if (!breakdown || selectedReportIds.length === 0) return;
    setSendingBatch(true);
    setError(null);
    try {
      await api.createRfqBatch({
        breakdown_id: breakdown.id,
        match_report_ids: selectedReportIds,
        quantity_requested: breakdown.quantity_needed,
        urgency: breakdown.urgency,
        pickup_or_courier: "EMERGENCY_PICKUP",
        notes: `Batch RFQ for ${breakdown.request_code}`,
      });
      setBanner(`Sent ${selectedReportIds.length} RFQ(s) to selected suppliers.`);
      setSelectedReportIds([]);
      setTimeout(() => navigate("/rfqs"), 750);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to send batch RFQ");
    } finally {
      setSendingBatch(false);
    }
  };

  const handleRequestSourcing = async (
    candidate: MatchCandidate,
    quantity: number,
    pickupMode: string,
    notes: string,
    mode: "RFQ" | "DIRECT" = "RFQ"
  ) => {
    await api.createSourcing({
      breakdown_id: breakdownId,
      match_report_id: candidate.report_id,
      quantity_requested: quantity,
      pickup_or_courier: pickupMode,
      urgency: breakdown?.urgency,
      mode,
      notes: notes || undefined,
    });
    setBanner(
      `${mode === "RFQ" ? "RFQ" : "Availability request"} sent to ${candidate.supplier_factory_name} for ${quantity}x ${candidate.part_name}.`
    );
    setTimeout(() => navigate(mode === "RFQ" ? "/rfqs" : "/sourcing"), 850);
  };

  if (loading) {
    return <div className="py-12 text-center text-sm text-slate-400">Evaluating deterministic compatibility...</div>;
  }
  if (!breakdown) {
    return <div className="text-sm text-rose-300">{error || "Breakdown not found"}</div>;
  }

  const renderCandidateCard = (c: MatchCandidate) => {
    const isChecked = selectedReportIds.includes(c.report_id);
    const mandMatched = c.mandatory_specs_matched ?? c.matched_specs.filter((s) => s.is_mandatory).length;
    const mandTotal =
      c.mandatory_specs_total ??
      mandMatched + c.missing_specs.filter((s) => s.is_mandatory).length + c.technical_differences.filter((s) => s.is_mandatory).length;

    return (
      <div
        key={c.report_id}
        className={`rounded-xl border p-5 transition ${
          isChecked
            ? "border-electric-500 bg-electric-600/10"
            : c.match_tier === "EXACT_MATCH"
            ? "border-slate-800 bg-navy-900 hover:border-emerald-500/40"
            : "border-amber-500/30 bg-navy-900 hover:border-amber-500/60"
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={() => toggleReportSelect(c.report_id)}
                  className="rounded border-slate-600 bg-navy-950 text-electric-500"
                />
                Select for RFQ
              </label>
              <MatchTierBadge tier={c.match_tier} />
              {c.supplier_is_simulated && <SimulatedBadge />}
              {c.supplier_verification_status && (
                <StatusBadge status={c.supplier_verification_status} />
              )}
              {c.requires_engineering_signoff && (
                <span className="inline-flex items-center gap-1 rounded border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                  <ShieldAlert className="h-3 w-3" /> Engineer Sign-off Required
                </span>
              )}
              {c.is_critical_safety_stock && (
                <span className="rounded border border-rose-500/35 bg-rose-500/10 px-2 py-0.5 text-[11px] text-rose-300">
                  Supplier Safety Stock
                </span>
              )}
            </div>

            <div>
              <h3 className="text-base font-bold text-white">{c.part_name}</h3>
              <p className="font-mono text-xs text-slate-400">
                {c.supplier_factory_name} ({c.supplier_city}) · SKU: {c.part_sku} · Condition: {c.condition}
              </p>
            </div>

            {c.classification_reason && (
              <p className="text-xs text-slate-300">{c.classification_reason}</p>
            )}

            <div className="flex flex-wrap gap-3 font-mono text-xs text-slate-300">
              <span className="flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 text-electric-400" />
                {c.recovery_projection.distance_km} km
              </span>
              <span className="flex items-center gap-1">
                <Clock className="h-3.5 w-3.5 text-electric-400" />
                Est. Lead+Transit: {c.recovery_projection.total_recovery_mins} min
              </span>
              <span className="text-emerald-400">
                Stock: {c.quantity_available} avail (needs {c.quantity_needed})
              </span>
              {c.technical_differences.length > 0 && (
                <span className="text-amber-300">
                  {c.technical_differences.length} spec difference(s)
                </span>
              )}
              {c.missing_specs.length > 0 && (
                <span className="text-amber-300">{c.missing_specs.length} missing spec(s)</span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-5 shrink-0">
            <div className="text-right font-mono">
              <div className="text-[11px] text-slate-400">Mandatory Fit</div>
              <div className="text-xl font-bold text-emerald-400 tabular-nums">
                {mandMatched} / {mandTotal}
              </div>
              <div className="text-[11px] text-slate-400 tabular-nums">
                {c.unit_price_estimate ? `${c.currency} ${c.unit_price_estimate.toFixed(2)} est.` : "Quote via RFQ"}
              </div>
            </div>

            <button
              onClick={() => setSelectedCandidate(c)}
              className="inline-flex items-center gap-2 rounded-lg bg-electric-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-electric-500 transition"
            >
              <FileSearch className="h-4 w-4" />
              3D Part & Report
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link to="/breakdowns" className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Back to Breakdowns
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          {selectedReportIds.length > 0 && (
            <button
              onClick={() => void handleSendBatchRfq()}
              disabled={sendingBatch}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 transition"
            >
              <Send className="h-3.5 w-3.5" />
              {sendingBatch ? "Sending RFQs..." : `Send RFQ to Selected (${selectedReportIds.length})`}
            </button>
          )}
          <Link
            to={`/map?breakdown_id=${breakdown.id}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-navy-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-slate-600"
          >
            <MapPin className="h-4 w-4 text-electric-400" />
            View Cluster Map
          </Link>
          <button
            onClick={() => void handleRerunMatch()}
            disabled={runningMatch}
            className="inline-flex items-center gap-1.5 rounded-lg border border-electric-500/40 bg-electric-600/15 px-3.5 py-2 text-xs font-semibold text-electric-300 hover:bg-electric-600/25"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${runningMatch ? "animate-spin" : ""}`} />
            Re-Run Matching
          </button>
        </div>
      </div>

      {banner && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 p-3.5 text-xs text-emerald-200">
          {banner}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Breakdown Header Card */}
      <div className="rounded-2xl border border-slate-800 bg-navy-900 p-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs font-bold text-electric-400">{breakdown.request_code}</span>
          <StatusBadge status={breakdown.urgency} />
          <StatusBadge status={breakdown.status} />
        </div>
        <h1 className="mt-2 text-xl font-bold text-white">
          {breakdown.machine_name} — <span className="text-electric-400">{breakdown.part_name_requested}</span>
        </h1>
        <p className="mt-1 text-xs text-slate-400">
          Quantity needed: <span className="font-mono text-white">{breakdown.quantity_needed}</span> · Max radius:{" "}
          <span className="font-mono text-white">{breakdown.max_search_radius_km} km</span> · Hourly downtime cost:{" "}
          <span className="font-mono text-amber-300">
            {breakdown.currency} {breakdown.downtime_cost_per_hr.toLocaleString()}/hr
          </span>
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          {breakdown.required_specs.map((sp) => (
            <span
              key={sp.id}
              className="rounded-md border border-slate-700 bg-navy-950 px-2.5 py-1 font-mono text-xs text-slate-200"
            >
              {sp.spec_key}: {sp.spec_value_num ?? sp.spec_value_text} {sp.unit_canonical || ""}
              {sp.is_mandatory && <span className="ml-1 text-rose-400">*</span>}
            </span>
          ))}
        </div>
      </div>

      {/* Deterministic Tier Tabs */}
      {matchRes && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => setActiveTab("EXACT")}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition ${
                  activeTab === "EXACT"
                    ? "bg-emerald-600/20 text-emerald-300 border border-emerald-500/40"
                    : "bg-navy-900 text-slate-400 border border-slate-800 hover:text-white"
                }`}
              >
                <CheckCircle2 className="h-4 w-4" />
                Exact Matches ({matchRes.exact_matches.length})
              </button>
              <button
                onClick={() => setActiveTab("ALTERNATIVES")}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition ${
                  activeTab === "ALTERNATIVES"
                    ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                    : "bg-navy-900 text-slate-400 border border-slate-800 hover:text-white"
                }`}
              >
                <AlertTriangle className="h-4 w-4" />
                Potential Alternatives ({matchRes.potential_alternatives.length})
              </button>
              <button
                onClick={() => setActiveTab("INCOMPATIBLE")}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition ${
                  activeTab === "INCOMPATIBLE"
                    ? "bg-rose-500/20 text-rose-300 border border-rose-500/40"
                    : "bg-navy-900 text-slate-400 border border-slate-800 hover:text-white"
                }`}
              >
                <XCircle className="h-4 w-4" />
                Incompatible / Excluded ({matchRes.incompatible_summary.length})
              </button>
            </div>
            <span className="text-[11px] text-slate-400">
              {matchRes.total_evaluated} eligible network candidates evaluated
            </span>
          </div>

          <p className="text-xs text-slate-400">{matchRes.methodology_note}</p>

          {activeTab === "EXACT" && (
            <div className="space-y-3">
              {matchRes.exact_matches.length === 0 ? (
                <div className="rounded-xl border border-slate-800 bg-navy-900 p-8 text-center text-sm text-slate-400">
                  No 100% exact specification matches found within {breakdown.max_search_radius_km} km. Check the
                  Potential Alternatives tab for engineer-reviewable options.
                </div>
              ) : (
                matchRes.exact_matches.map(renderCandidateCard)
              )}
            </div>
          )}

          {activeTab === "ALTERNATIVES" && (
            <div className="space-y-3">
              {matchRes.potential_alternatives.length === 0 ? (
                <div className="rounded-xl border border-slate-800 bg-navy-900 p-8 text-center text-sm text-slate-400">
                  No potential alternatives found.
                </div>
              ) : (
                matchRes.potential_alternatives.map(renderCandidateCard)
              )}
            </div>
          )}

          {activeTab === "INCOMPATIBLE" && (
            <div className="rounded-xl border border-slate-800 bg-navy-900 overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-navy-950 text-slate-400 font-mono uppercase">
                  <tr>
                    <th className="px-4 py-3">SKU</th>
                    <th className="px-4 py-3">Part & Supplier</th>
                    <th className="px-4 py-3">Distance</th>
                    <th className="px-4 py-3">Disqualifying Specification Failures</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {matchRes.incompatible_summary.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                        No incompatible candidates evaluated in this category.
                      </td>
                    </tr>
                  ) : (
                    matchRes.incompatible_summary.map((inc) => (
                      <tr key={inc.report_id}>
                        <td className="px-4 py-3 font-mono text-slate-300">{inc.part_sku}</td>
                        <td className="px-4 py-3">
                          <div className="text-slate-200">{inc.part_name}</div>
                          <div className="text-[11px] text-slate-500">{inc.supplier_factory_name}</div>
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-400">{inc.distance_km} km</td>
                        <td className="px-4 py-3 text-rose-300">
                          {inc.disqualifiers.join("; ")}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <IntelligenceReportDrawer
        candidate={selectedCandidate}
        onClose={() => setSelectedCandidate(null)}
        onRequestSourcing={handleRequestSourcing}
      />
    </div>
  );
};
