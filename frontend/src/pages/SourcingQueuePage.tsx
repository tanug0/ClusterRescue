import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  CheckCircle2,
  ClipboardCheck,
  History,
  Lock,
  PackageCheck,
  ShieldAlert,
  Truck,
  X,
  XCircle,
} from "lucide-react";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import type { SourcingRequest } from "../types";
import { SimulatedBadge, StatusBadge } from "../components/ui/Badges";

export const SourcingQueuePage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState<"outbound" | "inbound" | "history">(
    user?.role === "SUPPLIER_MANAGER" ? "inbound" : "outbound"
  );
  const [outbound, setOutbound] = useState<SourcingRequest[]>([]);
  const [inbound, setInbound] = useState<SourcingRequest[]>([]);
  const [history, setHistory] = useState<SourcingRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Confirm modal
  const [confirmTarget, setConfirmTarget] = useState<SourcingRequest | null>(null);
  const [confDecision, setConfDecision] = useState<"CONFIRMED" | "PARTIAL" | "DECLINED">("CONFIRMED");
  const [confQty, setConfQty] = useState(1);
  const [confReadyMins, setConfReadyMins] = useState(15);
  const [confHoldMins, setConfHoldMins] = useState(240);
  const [confRemarks, setConfRemarks] = useState("");

  // Sign-off modal
  const [signoffTarget, setSignoffTarget] = useState<SourcingRequest | null>(null);
  const [signoffDecision, setSignoffDecision] = useState<"APPROVED" | "REJECTED">("APPROVED");
  const [signoffNotes, setSignoffNotes] = useState("");
  const [checkVerified, setCheckVerified] = useState(true);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [outList, inList, histList] = await Promise.all([
        api.listOutboundSourcing(),
        api.listInboundSourcing(),
        api.listTransactionHistory(),
      ]);
      setOutbound(outList);
      setInbound(inList);
      setHistory(histList);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load sourcing queue");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const runAction = async (fn: () => Promise<unknown>, successText: string) => {
    setError(null);
    setNotice(null);
    try {
      await fn();
      setNotice(successText);
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action failed");
    }
  };

  const handleConfirmSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmTarget) return;
    await runAction(
      () =>
        api.confirmSourcing(confirmTarget.id, {
          decision: confDecision,
          physical_stock_verified: confDecision !== "DECLINED",
          confirmed_quantity: confDecision === "DECLINED" ? 0 : confQty,
          confirmed_condition: "NEW",
          ready_for_dispatch_mins: confReadyMins,
          hold_duration_mins: confHoldMins,
          supplier_remarks: confRemarks || null,
        }),
      `Supplier confirmation recorded for sourcing #${confirmTarget.id}.`
    );
    setConfirmTarget(null);
  };

  const handleSignoffSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!signoffTarget) return;
    await runAction(
      () =>
        api.signoffSourcing(signoffTarget.id, {
          decision: signoffDecision,
          checklist_verified: checkVerified
            ? ["Technical differences reviewed", "Physical interface fit verified"]
            : [],
          justification_notes: signoffNotes,
        }),
      `Engineering sign-off (${signoffDecision}) recorded.`
    );
    setSignoffTarget(null);
    setSignoffNotes("");
  };

  const list = tab === "outbound" ? outbound : tab === "inbound" ? inbound : history;
  const canEngineerSign =
    user?.role === "MAINTENANCE_ENGINEER" || user?.role === "PLATFORM_ADMIN";

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            Sourcing Queue & Transaction History
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Track quotation selection, supplier physical stock confirmation, engineering approval gates, atomic holds, dispatch, and audit logs.
          </p>
        </div>
        <button
          onClick={() => navigate("/rfqs")}
          className="rounded-lg border border-slate-700 bg-navy-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-electric-500/50 hover:text-white"
        >
          Go to RFQ & Quotations →
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => setTab("outbound")}
          className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${
            tab === "outbound"
              ? "bg-electric-600 text-white"
              : "border border-slate-800 bg-navy-900 text-slate-400 hover:text-white"
          }`}
        >
          Outbound Requests ({outbound.length})
        </button>
        <button
          onClick={() => setTab("inbound")}
          className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${
            tab === "inbound"
              ? "bg-electric-600 text-white"
              : "border border-slate-800 bg-navy-900 text-slate-400 hover:text-white"
          }`}
        >
          Inbound Supplier Queue ({inbound.length})
        </button>
        <button
          onClick={() => setTab("history")}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition ${
            tab === "history"
              ? "bg-electric-600 text-white"
              : "border border-slate-800 bg-navy-900 text-slate-400 hover:text-white"
          }`}
        >
          <History className="h-3.5 w-3.5" />
          Transaction History ({history.length})
        </button>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 p-3.5 text-xs text-emerald-200">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 p-3.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-400">Loading sourcing pipeline...</div>
      ) : list.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-navy-900 p-8 text-center text-sm text-slate-400">
          No {tab} sourcing records found.
        </div>
      ) : (
        <div className="space-y-4">
          {list.map((req) => (
            <div key={req.id} className="rounded-2xl border border-slate-800 bg-navy-900 p-5 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-electric-400">
                      {req.rfq_group_code ? `${req.rfq_group_code} · ` : ""}SRC-{req.id} · {req.breakdown_code}
                    </span>
                    <StatusBadge status={req.status} />
                    {req.supplier_is_simulated && <SimulatedBadge />}
                    {req.requires_engineering_signoff && !req.has_engineering_approval && (
                      <span className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-300">
                        <ShieldAlert className="h-3 w-3" /> Engineering Sign-off Gate
                      </span>
                    )}
                  </div>

                  <div className="text-base font-bold text-white">
                    {req.quantity_requested}x {req.part_name}{" "}
                    <span className="font-mono text-xs font-normal text-slate-400">({req.part_sku})</span>
                  </div>
                  <div className="text-xs text-slate-400">
                    Requester: <span className="text-slate-200">{req.requester_factory_name}</span> → Supplier:{" "}
                    <span className="text-slate-200">{req.supplier_factory_name}</span> · Logistics:{" "}
                    <span className="font-mono text-slate-300">{req.pickup_or_courier}</span>
                    {req.agreed_unit_price !== null && (
                      <span className="ml-2 font-mono text-emerald-400">
                        · Agreed: USD {req.agreed_unit_price.toFixed(2)}/u
                      </span>
                    )}
                  </div>
                </div>

                {/* Action Buttons */}
                {tab !== "history" && (
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Select Quotation if supplier responded */}
                    {req.status === "SUPPLIER_RESPONDED" &&
                      (tab === "outbound" || user?.role === "PLATFORM_ADMIN") && (
                        <button
                          onClick={() =>
                            void runAction(
                              () => api.selectQuotation(req.id),
                              "Quotation selected. Supplier can now confirm physical stock."
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          Select Quotation
                        </button>
                      )}

                    {/* Supplier Confirmation */}
                    {["REQUESTED", "RFQ_CREATED", "QUOTATION_SELECTED"].includes(req.status) &&
                      (tab === "inbound" || user?.role === "PLATFORM_ADMIN") && (
                        <button
                          onClick={() => {
                            setConfirmTarget(req);
                            setConfQty(req.quantity_requested);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-electric-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-electric-500"
                        >
                          <ClipboardCheck className="h-4 w-4" />
                          Confirm Physical Stock
                        </button>
                      )}

                    {/* Engineering Sign-Off */}
                    {req.requires_engineering_signoff &&
                      !req.has_engineering_approval &&
                      ["REQUESTED", "QUOTATION_SELECTED", "SUPPLIER_CONFIRMED"].includes(req.status) &&
                      (tab === "outbound" || user?.role === "PLATFORM_ADMIN") && (
                        <button
                          onClick={() => setSignoffTarget(req)}
                          disabled={!canEngineerSign}
                          title={
                            canEngineerSign
                              ? "Submit maintenance engineer sign-off"
                              : "Requires MAINTENANCE_ENGINEER role"
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/50 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/25 disabled:opacity-40"
                        >
                          <ShieldAlert className="h-4 w-4" />
                          {canEngineerSign ? "Engineer Sign-Off" : "Needs Engineer Account"}
                        </button>
                      )}

                    {/* Atomic Stock Reserve */}
                    {(req.status === "ENGINEERING_APPROVED" ||
                      (req.status === "SUPPLIER_CONFIRMED" && !req.requires_engineering_signoff)) && (
                      <button
                        onClick={() =>
                          void runAction(
                            () => api.reserveSourcing(req.id),
                            "Stock reserved atomically with hold expiration."
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                      >
                        <Lock className="h-4 w-4" />
                        Lock Stock Hold
                      </button>
                    )}

                    {/* Dispatch */}
                    {req.status === "RESERVED" &&
                      (tab === "inbound" || user?.role === "PLATFORM_ADMIN") && (
                        <button
                          onClick={() =>
                            void runAction(
                              () => api.dispatchSourcing(req.id),
                              "Part marked as DISPATCHED."
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-cyan-500"
                        >
                          <Truck className="h-4 w-4" />
                          Mark Dispatched
                        </button>
                      )}

                    {/* Receive & Recover */}
                    {["RESERVED", "DISPATCHED"].includes(req.status) &&
                      (tab === "outbound" || user?.role === "PLATFORM_ADMIN") && (
                        <button
                          onClick={() =>
                            void runAction(
                              () => api.receiveSourcing(req.id),
                              "Part received and breakdown marked RECOVERED!"
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                        >
                          <PackageCheck className="h-4 w-4" />
                          Confirm Receipt & Recover Line
                        </button>
                      )}

                    {/* Cancel */}
                    {!["RECEIVED", "CANCELLED", "DECLINED", "REJECTED", "EXPIRED"].includes(req.status) && (
                      <button
                        onClick={() =>
                          void runAction(
                            () => api.cancelSourcing(req.id),
                            "Sourcing request cancelled and any held stock released."
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:border-rose-500/50 hover:text-rose-300"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Cancel
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Audit Timeline */}
              <div className="rounded-xl border border-slate-800/80 bg-navy-950/70 p-3.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Audit & Custody Event Trail
                </div>
                <div className="space-y-1.5">
                  {req.events.map((ev) => (
                    <div key={ev.id} className="flex items-start gap-2 text-xs">
                      <CheckCircle2 className="h-3.5 w-3.5 mt-0.5 text-electric-400 shrink-0" />
                      <span className="font-mono text-[11px] text-slate-400 shrink-0">
                        {new Date(ev.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </span>
                      <span className="font-mono text-[11px] text-electric-300 shrink-0">[{ev.to_status}]</span>
                      <span className="text-slate-300">{ev.summary}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Supplier Confirmation Modal */}
      {confirmTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/75 backdrop-blur-sm" onClick={() => setConfirmTarget(null)} />
          <form
            onSubmit={handleConfirmSubmit}
            className="relative z-10 w-full max-w-lg rounded-2xl border border-slate-800 bg-navy-900 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-base font-bold text-white">Supplier Physical Stock Confirmation</h2>
              <button type="button" onClick={() => setConfirmTarget(null)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="text-xs text-slate-300">
              Confirm physical shelf count and dispatch readiness for{" "}
              <strong className="text-white">{confirmTarget.part_name}</strong> ({confirmTarget.part_sku}).
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400">Decision</label>
                <select
                  value={confDecision}
                  onChange={(e) => setConfDecision(e.target.value as "CONFIRMED" | "PARTIAL" | "DECLINED")}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-xs text-white"
                >
                  <option value="CONFIRMED">CONFIRMED (Full Qty)</option>
                  <option value="PARTIAL">PARTIAL</option>
                  <option value="DECLINED">DECLINED</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400">Confirmed Qty</label>
                <input
                  type="number"
                  min={0}
                  max={confirmTarget.quantity_requested}
                  value={confQty}
                  onChange={(e) => setConfQty(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400">Ready for Dispatch (mins)</label>
                <input
                  type="number"
                  min={0}
                  value={confReadyMins}
                  onChange={(e) => setConfReadyMins(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400">Hold Window (mins)</label>
                <input
                  type="number"
                  min={15}
                  value={confHoldMins}
                  onChange={(e) => setConfHoldMins(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-xs text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400">Gate / Bin Dispatch Remarks</label>
              <textarea
                rows={2}
                value={confRemarks}
                onChange={(e) => setConfRemarks(e.target.value)}
                placeholder="Verified sealed box on shelf; ready at security gate."
                className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-xs text-white"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmTarget(null)}
                className="rounded-lg border border-slate-700 px-4 py-2 text-xs text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-electric-600 px-4 py-2 text-xs font-semibold text-white hover:bg-electric-500"
              >
                Submit Confirmation
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Engineering Sign-Off Modal */}
      {signoffTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/75 backdrop-blur-sm" onClick={() => setSignoffTarget(null)} />
          <form
            onSubmit={handleSignoffSubmit}
            className="relative z-10 w-full max-w-lg rounded-2xl border border-amber-500/40 bg-navy-900 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-base font-bold text-amber-300">Maintenance Engineer Fit Sign-Off</h2>
              <button type="button" onClick={() => setSignoffTarget(null)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="text-xs text-slate-300">
              Candidate <strong className="text-white">{signoffTarget.part_name}</strong> carries specification
              differences or missing fields. Record explicit engineering judgment before locking stock.
            </p>

            <div>
              <label className="block text-xs text-slate-400">Engineering Decision</label>
              <select
                value={signoffDecision}
                onChange={(e) => setSignoffDecision(e.target.value as "APPROVED" | "REJECTED")}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-xs text-white"
              >
                <option value="APPROVED">APPROVED — Safe for Machine Recovery</option>
                <option value="REJECTED">REJECTED — Unsafe / Unsuitable Fit</option>
              </select>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-200">
              <input
                type="checkbox"
                checked={checkVerified}
                onChange={(e) => setCheckVerified(e.target.checked)}
              />
              Verified mechanical/electrical differences & operating envelope
            </label>

            <div>
              <label className="block text-xs text-slate-400">Technical Justification *</label>
              <textarea
                required
                minLength={5}
                rows={3}
                value={signoffNotes}
                onChange={(e) => setSignoffNotes(e.target.value)}
                placeholder="Document shaft/seal/load verification notes..."
                className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-xs text-white"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSignoffTarget(null)}
                className="rounded-lg border border-slate-700 px-4 py-2 text-xs text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-navy-950 hover:bg-amber-400"
              >
                Record Sign-Off
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
