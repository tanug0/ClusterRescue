import React, { Suspense, lazy, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Clock,
  HelpCircle,
  MapPin,
  ShieldAlert,
  Wrench,
  X,
  XCircle,
} from "lucide-react";
import type { MatchCandidate } from "../../types";
import { MatchTierBadge, SimulatedBadge, StatusBadge } from "../ui/Badges";

const PartInspector3D = lazy(() =>
  import("../three/PartInspector3D").then((m) => ({ default: m.PartInspector3D }))
);

interface Props {
  candidate: MatchCandidate | null;
  onClose: () => void;
  onRequestSourcing: (
    candidate: MatchCandidate,
    quantity: number,
    pickupMode: string,
    notes: string,
    mode?: "RFQ" | "DIRECT"
  ) => Promise<void>;
}

export const IntelligenceReportDrawer: React.FC<Props> = ({
  candidate,
  onClose,
  onRequestSourcing,
}) => {
  const [qty, setQty] = useState<number>(
    candidate ? Math.min(candidate.quantity_needed, candidate.quantity_available) : 1
  );
  const [pickupMode, setPickupMode] = useState("EMERGENCY_PICKUP");
  const [requestMode, setRequestMode] = useState<"RFQ" | "DIRECT">("RFQ");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (candidate) {
      setQty(Math.max(1, Math.min(candidate.quantity_needed, candidate.quantity_available)));
      setError(null);
      setNotes("");
    }
  }, [candidate]);

  if (!candidate) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await onRequestSourcing(candidate, qty, pickupMode, notes, requestMode);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit sourcing request");
    } finally {
      setSubmitting(false);
    }
  };

  const proj = candidate.recovery_projection;
  const mandMatched = candidate.mandatory_specs_matched ?? candidate.matched_specs.filter((s) => s.is_mandatory).length;
  const mandTotal =
    candidate.mandatory_specs_total ??
    mandMatched + candidate.missing_specs.filter((s) => s.is_mandatory).length + candidate.technical_differences.filter((s) => s.is_mandatory).length;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fixed inset-0 bg-black/75 backdrop-blur-sm" onClick={onClose} />
      <div className="relative z-10 flex h-full w-full max-w-3xl flex-col bg-navy-900 border-l border-slate-800 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 px-6 py-5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <MatchTierBadge tier={candidate.match_tier} />
              {candidate.supplier_is_simulated && <SimulatedBadge />}
              {candidate.supplier_verification_status && (
                <StatusBadge status={candidate.supplier_verification_status} />
              )}
              {candidate.requires_engineering_signoff && (
                <span className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-300">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Engineering Sign-off Required
                </span>
              )}
            </div>
            <h2 className="mt-2.5 text-lg font-bold text-white">{candidate.part_name}</h2>
            <p className="mt-0.5 font-mono text-xs text-slate-400">
              SKU: {candidate.part_sku} · MPN: {candidate.manufacturer_part_no || "N/A"} · Supplier:{" "}
              <span className="text-slate-200">{candidate.supplier_factory_name}</span> ({candidate.supplier_city})
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg border border-slate-700 p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* 3D Component Inspection */}
          <Suspense
            fallback={
              <div className="h-52 rounded-xl border border-slate-800 bg-navy-950 flex items-center justify-center text-xs text-slate-400">
                Loading 3D component inspector...
              </div>
            }
          >
            <PartInspector3D
              categoryCode={candidate.category_code || ""}
              partName={candidate.part_name}
              matchTier={candidate.match_tier}
              specsSummary={[...candidate.matched_specs, ...candidate.technical_differences]}
            />
          </Suspense>

          {/* Deterministic Classification Evidence */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl border border-slate-800 bg-navy-950/70 p-4">
              <div className="text-xs text-slate-400">Mandatory Specs Satisfied</div>
              <div className="mt-1 font-mono text-2xl font-bold text-electric-400 tabular-nums">
                {mandMatched} / {mandTotal}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                Condition: {candidate.condition}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-navy-950/70 p-4">
              <div className="text-xs text-slate-400">Corridor Distance</div>
              <div className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
                {proj.distance_km} km
              </div>
              <div className="mt-1 text-[11px] text-slate-500 flex items-center gap-1">
                <MapPin className="h-3 w-3" /> {candidate.supplier_city}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-navy-950/70 p-4">
              <div className="text-xs text-slate-400">Est. Lead & Transit Time</div>
              <div className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
                {proj.total_recovery_mins} min
              </div>
              <div className="mt-1 text-[11px] text-slate-400 tabular-nums">
                Stock: {candidate.quantity_available} avail (needs {candidate.quantity_needed})
              </div>
            </div>
          </div>

          {/* Classification Reason */}
          {candidate.classification_reason && (
            <div className="rounded-xl border border-slate-800 bg-navy-800/70 p-4 text-xs text-slate-200">
              <span className="font-semibold text-electric-400">Classification Basis: </span>
              {candidate.classification_reason}
            </div>
          )}

          {/* Lead Time Breakdown */}
          <div className="rounded-xl border border-slate-800 bg-navy-800/60 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
              <Clock className="h-4 w-4 text-electric-400" />
              Estimated Preparation & Corridor Transit Model
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center font-mono text-xs">
              <div className="rounded-lg bg-navy-950/70 p-2.5 border border-slate-800">
                <div className="text-slate-400">Confirm Est.</div>
                <div className="mt-1 text-sm font-semibold text-white">{proj.confirm_estimate_mins} min</div>
              </div>
              <div className="rounded-lg bg-navy-950/70 p-2.5 border border-slate-800">
                <div className="text-slate-400">Pick & Pack</div>
                <div className="mt-1 text-sm font-semibold text-white">{proj.handling_mins} min</div>
              </div>
              <div className="rounded-lg bg-navy-950/70 p-2.5 border border-slate-800">
                <div className="text-slate-400">Transit ({proj.distance_km} km)</div>
                <div className="mt-1 text-sm font-semibold text-white">{proj.transit_mins} min</div>
              </div>
            </div>
          </div>

          {/* Stock & Safety Flags */}
          {candidate.stock_and_safety_flags.length > 0 && (
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-300">
                <AlertTriangle className="h-4 w-4" />
                Operational & Stock Considerations
              </div>
              {candidate.stock_and_safety_flags.map((flag, i) => (
                <div key={i} className="text-xs text-amber-100/90">
                  • {flag}
                </div>
              ))}
            </div>
          )}

          {/* Technical Differences */}
          {candidate.technical_differences.length > 0 && (
            <div>
              <h3 className="flex items-center gap-2 text-sm font-semibold text-amber-300">
                <AlertTriangle className="h-4 w-4" />
                Technical Differences ({candidate.technical_differences.length})
              </h3>
              <div className="mt-2 overflow-hidden rounded-xl border border-amber-500/30 bg-navy-950/60">
                <table className="w-full text-left text-xs">
                  <thead className="bg-navy-800/80 text-slate-400 font-mono">
                    <tr>
                      <th className="px-3 py-2">Spec</th>
                      <th className="px-3 py-2">Required</th>
                      <th className="px-3 py-2">Candidate</th>
                      <th className="px-3 py-2">Engineering Impact</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {candidate.technical_differences.map((row) => (
                      <tr key={row.spec_key}>
                        <td className="px-3 py-2.5 font-mono text-slate-200">{row.spec_key}</td>
                        <td className="px-3 py-2.5 font-mono text-slate-300">{row.required_display}</td>
                        <td className="px-3 py-2.5 font-mono text-amber-300">{row.candidate_display || "—"}</td>
                        <td className="px-3 py-2.5 text-slate-300">{row.impact_note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Missing Specifications */}
          {candidate.missing_specs.length > 0 && (
            <div>
              <h3 className="flex items-center gap-2 text-sm font-semibold text-amber-300">
                <HelpCircle className="h-4 w-4" />
                Missing / Unverified Specifications ({candidate.missing_specs.length})
              </h3>
              <div className="mt-2 space-y-2">
                {candidate.missing_specs.map((row) => (
                  <div
                    key={row.spec_key}
                    className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between font-mono">
                      <span className="font-semibold text-amber-200">{row.spec_key}</span>
                      <span className="text-slate-400">Required: {row.required_display}</span>
                    </div>
                    <p className="mt-1 text-slate-300">{row.impact_note}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Matched Specs */}
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              Verified Matched Specifications ({candidate.matched_specs.length})
            </h3>
            <div className="mt-2 overflow-hidden rounded-xl border border-slate-800 bg-navy-950/60">
              <table className="w-full text-left text-xs">
                <thead className="bg-navy-800/80 text-slate-400 font-mono">
                  <tr>
                    <th className="px-3 py-2">Parameter</th>
                    <th className="px-3 py-2">Required</th>
                    <th className="px-3 py-2">Candidate</th>
                    <th className="px-3 py-2">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {candidate.matched_specs.map((row) => (
                    <tr key={row.spec_key}>
                      <td className="px-3 py-2 font-mono text-slate-200">{row.spec_key}</td>
                      <td className="px-3 py-2 font-mono text-slate-300">{row.required_display}</td>
                      <td className="px-3 py-2 font-mono text-emerald-300">{row.candidate_display}</td>
                      <td className="px-3 py-2 text-slate-300">{row.impact_note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Engineering Checklist */}
          {candidate.verification_checklist.length > 0 && (
            <div className="rounded-xl border border-electric-500/30 bg-electric-600/10 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-electric-300">
                <ClipboardList className="h-4 w-4" />
                Mandatory Maintenance Engineer Verification Checklist
              </div>
              <ul className="mt-2 space-y-1.5 text-xs text-slate-200">
                {candidate.verification_checklist.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <Wrench className="h-3.5 w-3.5 mt-0.5 text-electric-400 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Disqualifiers if Incompatible */}
          {candidate.disqualifiers.length > 0 && (
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-rose-300">
                <XCircle className="h-4 w-4" />
                Compatibility Disqualifiers
              </div>
              <ul className="mt-2 space-y-1 text-xs text-rose-200">
                {candidate.disqualifiers.map((d, i) => (
                  <li key={i}>• {d}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Footer Sourcing Action */}
        {candidate.match_tier !== "INCOMPATIBLE" && (
          <form onSubmit={handleSubmit} className="border-t border-slate-800 bg-navy-950/90 px-6 py-4 space-y-3">
            {error && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
                {error}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-400">
                  Qty (Avail: {candidate.quantity_available})
                </label>
                <input
                  type="number"
                  min={1}
                  max={candidate.quantity_available}
                  value={qty}
                  onChange={(e) => setQty(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-900 px-3 py-2 font-mono text-xs text-white focus:border-electric-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-400">Workflow Mode</label>
                <select
                  value={requestMode}
                  onChange={(e) => setRequestMode(e.target.value as "RFQ" | "DIRECT")}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-900 px-3 py-2 text-xs text-white focus:border-electric-500 focus:outline-none"
                >
                  <option value="RFQ">Formal RFQ (Quote First)</option>
                  <option value="DIRECT">Direct Availability Hold</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-400">Logistics Mode</label>
                <select
                  value={pickupMode}
                  onChange={(e) => setPickupMode(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-900 px-3 py-2 text-xs text-white focus:border-electric-500 focus:outline-none"
                >
                  <option value="EMERGENCY_PICKUP">Emergency Runner Pickup</option>
                  <option value="DEDICATED_COURIER">Dedicated Courier</option>
                  <option value="INTERNAL_VAN">Factory Dispatch Van</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-400">Sourcing Note</label>
                <input
                  type="text"
                  placeholder="Line-down urgent..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-900 px-3 py-2 text-xs text-white focus:border-electric-500 focus:outline-none"
                />
              </div>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-slate-400">
                {candidate.requires_engineering_signoff
                  ? "Requires engineering sign-off before stock reservation."
                  : "Unconfirmed stock is never guaranteed until supplier responds."}
              </span>
              <button
                type="submit"
                disabled={submitting}
                className="shrink-0 rounded-lg bg-electric-600 px-4 py-2 text-xs font-semibold text-white hover:bg-electric-500 disabled:opacity-50 transition"
              >
                {submitting
                  ? "Submitting..."
                  : requestMode === "RFQ"
                  ? "Send RFQ to Supplier"
                  : "Request Availability & Hold"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
