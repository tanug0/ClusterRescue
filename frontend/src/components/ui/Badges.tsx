import React from "react";
import { AlertTriangle, CheckCircle2, Clock, Cpu, ShieldAlert, Truck, XCircle } from "lucide-react";

export const SimulatedBadge: React.FC<{ className?: string }> = ({ className = "" }) => (
  <span
    title="Simulated industrial cluster benchmark record"
    className={`inline-flex items-center gap-1 rounded border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-amber-300 ${className}`}
  >
    <Cpu className="h-2.5 w-2.5" />
    Simulated
  </span>
);

export const MatchTierBadge: React.FC<{ tier: string }> = ({ tier }) => {
  if (tier === "EXACT_MATCH") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
        <CheckCircle2 className="h-3.5 w-3.5" />
        Exact Specification Match
      </span>
    );
  }
  if (tier === "POTENTIAL_ALTERNATIVE") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
        <AlertTriangle className="h-3.5 w-3.5" />
        Potential Alternative — Engineer Review
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-0.5 text-xs font-semibold text-rose-300">
      <XCircle className="h-3.5 w-3.5" />
      Incompatible
    </span>
  );
};

export const StatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const styles: Record<string, string> = {
    CRITICAL_LINE_DOWN: "border-rose-500/40 bg-rose-500/15 text-rose-300",
    HIGH_DEGRADED: "border-amber-500/40 bg-amber-500/15 text-amber-300",
    PLANNED_MAINTENANCE: "border-slate-600 bg-slate-800 text-slate-300",
    OPEN: "border-rose-500/40 bg-rose-500/15 text-rose-300",
    MATCHING: "border-electric-500/40 bg-electric-500/15 text-electric-400",
    SOURCING_IN_PROGRESS: "border-amber-500/40 bg-amber-500/15 text-amber-300",
    PART_RESERVED: "border-electric-500/40 bg-electric-500/15 text-electric-300",
    IN_TRANSIT: "border-cyan-500/40 bg-cyan-500/15 text-cyan-300",
    RECOVERED: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
    RFQ_CREATED: "border-amber-500/40 bg-amber-500/15 text-amber-300",
    REQUESTED: "border-amber-500/40 bg-amber-500/15 text-amber-300",
    SUPPLIER_RESPONDED: "border-electric-500/40 bg-electric-500/15 text-electric-300",
    QUOTATION_SELECTED: "border-cyan-500/40 bg-cyan-500/15 text-cyan-300",
    SUPPLIER_CONFIRMED: "border-electric-500/40 bg-electric-500/15 text-electric-300",
    ENGINEERING_APPROVED: "border-cyan-500/40 bg-cyan-500/15 text-cyan-300",
    RESERVED: "border-electric-500/40 bg-electric-500/20 text-electric-300",
    DISPATCHED: "border-cyan-500/40 bg-cyan-500/15 text-cyan-300",
    RECEIVED: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
    DECLINED: "border-rose-500/40 bg-rose-500/15 text-rose-300",
    REJECTED: "border-rose-500/40 bg-rose-500/15 text-rose-300",
    CANCELLED: "border-slate-700 bg-slate-800 text-slate-400",
    EXPIRED: "border-slate-700 bg-slate-800 text-slate-400",
    VERIFIED: "border-emerald-500/35 bg-emerald-500/10 text-emerald-300",
    VERIFICATION_PENDING: "border-amber-500/35 bg-amber-500/10 text-amber-300",
    UNVERIFIED: "border-slate-600 bg-slate-800 text-slate-300",
    SIMULATED_DEMO: "border-amber-500/35 bg-amber-500/10 text-amber-300",
    PENDING: "border-amber-500/35 bg-amber-500/10 text-amber-300",
    SUSPENDED: "border-rose-500/35 bg-rose-500/10 text-rose-300",
    AVAILABLE: "border-emerald-500/35 bg-emerald-500/10 text-emerald-300",
    LOW_STOCK: "border-amber-500/35 bg-amber-500/10 text-amber-300",
    UNAVAILABLE: "border-rose-500/35 bg-rose-500/10 text-rose-300",
    STALE: "border-amber-500/40 bg-amber-500/15 text-amber-200",
  };
  const cls = styles[status] || "border-slate-700 bg-slate-800 text-slate-300";
  const Icon =
    status === "RECOVERED" || status === "RECEIVED"
      ? CheckCircle2
      : status === "DISPATCHED" || status === "IN_TRANSIT"
      ? Truck
      : status === "CRITICAL_LINE_DOWN"
      ? ShieldAlert
      : Clock;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium tracking-wide ${cls}`}
    >
      <Icon className="h-3 w-3" />
      {status.replace(/_/g, " ")}
    </span>
  );
};
