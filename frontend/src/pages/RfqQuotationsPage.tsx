import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  CheckCircle2,
  ClipboardList,
  Clock,
  DollarSign,
  FileCheck2,
  Inbox,
  Send,
  X,
  XCircle,
} from "lucide-react";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import type { BreakdownRequest, SourcingRequest } from "../types";
import { MatchTierBadge, SimulatedBadge, StatusBadge } from "../components/ui/Badges";

export const RfqQuotationsPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState<"compare" | "inbox">(
    user?.role === "SUPPLIER_MANAGER" ? "inbox" : "compare"
  );
  const [breakdowns, setBreakdowns] = useState<BreakdownRequest[]>([]);
  const [selectedBrkId, setSelectedBrkId] = useState<number | undefined>(undefined);
  const [outboundRfqs, setOutboundRfqs] = useState<SourcingRequest[]>([]);
  const [inboundRfqs, setInboundRfqs] = useState<SourcingRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Quote submission modal
  const [quoteTarget, setQuoteTarget] = useState<SourcingRequest | null>(null);
  const [quoteDecision, setQuoteDecision] = useState<"QUOTED" | "REJECTED">("QUOTED");
  const [quoteQty, setQuoteQty] = useState(1);
  const [quoteUnitPrice, setQuoteUnitPrice] = useState("15.00");
  const [quoteDispatchMins, setQuoteDispatchMins] = useState(20);
  const [quoteValidMins, setQuoteValidMins] = useState(360);
  const [quoteNotes, setQuoteNotes] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [brks, comp, inb] = await Promise.all([
        api.listBreakdowns(),
        api.compareQuotations(selectedBrkId),
        api.listInboundSourcing(),
      ]);
      setBreakdowns(brks);
      setOutboundRfqs(comp);
      setInboundRfqs(inb);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load RFQs & quotations");
    } finally {
      setLoading(false);
    }
  }, [selectedBrkId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSelectQuotation = async (sourcingId: number) => {
    setError(null);
    setNotice(null);
    try {
      await api.selectQuotation(sourcingId);
      setNotice("Quotation selected. Proceed to Sourcing Queue for final stock confirmation and reservation.");
      await loadData();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to select quotation");
    }
  };

  const handleSubmitQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quoteTarget) return;
    setError(null);
    setNotice(null);
    try {
      await api.quoteSourcing(quoteTarget.id, {
        decision: quoteDecision,
        confirmed_quantity: quoteDecision === "REJECTED" ? 0 : Number(quoteQty),
        unit_price: quoteDecision === "REJECTED" ? 0 : Number(quoteUnitPrice),
        currency: "USD",
        estimated_dispatch_mins: Number(quoteDispatchMins),
        valid_duration_mins: Number(quoteValidMins),
        notes: quoteNotes || null,
      });
      setQuoteTarget(null);
      setQuoteNotes("");
      setNotice(
        quoteDecision === "REJECTED"
          ? "RFQ declined and logged."
          : "Supplier quotation submitted to requester for comparison."
      );
      await loadData();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to submit quotation");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            RFQ Inbox & Quotation Comparison
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Issue Requests for Quotation, respond with verified pricing and dispatch lead times, and compare supplier quotes side-by-side.
          </p>
        </div>
        <button
          onClick={() => navigate("/sourcing")}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-navy-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-electric-500/50 hover:text-white"
        >
          <ClipboardList className="h-4 w-4 text-electric-400" />
          Open Sourcing Queue
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <button
            onClick={() => setTab("compare")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition ${
              tab === "compare"
                ? "bg-electric-600 text-white"
                : "border border-slate-800 bg-navy-900 text-slate-400 hover:text-white"
            }`}
          >
            <FileCheck2 className="h-3.5 w-3.5" />
            Quotation Comparison ({outboundRfqs.length})
          </button>
          <button
            onClick={() => setTab("inbox")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition ${
              tab === "inbox"
                ? "bg-electric-600 text-white"
                : "border border-slate-800 bg-navy-900 text-slate-400 hover:text-white"
            }`}
          >
            <Inbox className="h-3.5 w-3.5" />
            Supplier RFQ Inbox ({inboundRfqs.length})
          </button>
        </div>

        {tab === "compare" && breakdowns.length > 0 && (
          <select
            value={selectedBrkId ?? ""}
            onChange={(e) => setSelectedBrkId(e.target.value ? Number(e.target.value) : undefined)}
            className="rounded-lg border border-slate-700 bg-navy-900 px-3 py-2 font-mono text-xs text-white"
          >
            <option value="">All Breakdowns</option>
            {breakdowns.map((b) => (
              <option key={b.id} value={b.id}>
                {b.request_code} — {b.part_name_requested}
              </option>
            ))}
          </select>
        )}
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
        <div className="py-12 text-center text-sm text-slate-400">Loading RFQs and quotations...</div>
      ) : tab === "compare" ? (
        <div className="rounded-xl border border-slate-800 bg-navy-900 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-navy-950 text-slate-400 font-mono uppercase">
                <tr>
                  <th className="px-4 py-3">RFQ / Breakdown</th>
                  <th className="px-4 py-3">Supplier & Trust</th>
                  <th className="px-4 py-3">Part & Fit Class</th>
                  <th className="px-4 py-3">Quoted Qty</th>
                  <th className="px-4 py-3">Unit / Total Price</th>
                  <th className="px-4 py-3">Dispatch Est.</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {outboundRfqs.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                      No RFQs sent yet. Open an Active Breakdown to match suppliers and send RFQs.
                    </td>
                  </tr>
                ) : (
                  outboundRfqs.map((r) => {
                    const latestQuote = r.quotations?.[0];
                    return (
                      <tr key={r.id} className="hover:bg-navy-800/40">
                        <td className="px-4 py-3 font-mono">
                          <div className="text-electric-400 font-semibold">
                            {r.rfq_group_code || `SRC-${r.id}`}
                          </div>
                          <div className="text-[11px] text-slate-400">{r.breakdown_code}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-white flex items-center gap-1.5">
                            <span>{r.supplier_factory_name}</span>
                            {r.supplier_is_simulated && <SimulatedBadge />}
                          </div>
                          <div className="mt-1">
                            <StatusBadge status={r.supplier_verification_status || "SIMULATED_DEMO"} />
                          </div>
                        </td>
                        <td className="px-4 py-3 space-y-1">
                          <div className="font-medium text-slate-200">{r.part_name}</div>
                          <div className="font-mono text-[10px] text-slate-400">{r.part_sku}</div>
                          {r.match_tier && <MatchTierBadge tier={r.match_tier} />}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums">
                          {latestQuote ? (
                            <span className="text-emerald-400 font-bold">
                              {latestQuote.confirmed_quantity} / {r.quantity_requested}
                            </span>
                          ) : (
                            <span className="text-slate-500">Req: {r.quantity_requested}</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums">
                          {latestQuote && latestQuote.status !== "REJECTED" ? (
                            <div>
                              <div className="text-white font-semibold">
                                {latestQuote.currency} {latestQuote.unit_price.toFixed(2)} /u
                              </div>
                              <div className="text-[11px] text-emerald-400">
                                Total: {latestQuote.currency} {latestQuote.total_price.toFixed(2)}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-500">Awaiting quote</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono">
                          {latestQuote && latestQuote.status !== "REJECTED" ? (
                            <span className="inline-flex items-center gap-1 text-slate-200">
                              <Clock className="h-3 w-3 text-electric-400" />
                              {latestQuote.estimated_dispatch_mins} min
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={r.status} />
                        </td>
                        <td className="px-4 py-3 text-right">
                          {r.status === "SUPPLIER_RESPONDED" ? (
                            <button
                              onClick={() => void handleSelectQuotation(r.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Select Quote
                            </button>
                          ) : (
                            <button
                              onClick={() => navigate("/sourcing")}
                              className="rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] text-slate-300 hover:text-white"
                            >
                              Track →
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {inboundRfqs.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-navy-900 p-8 text-center text-sm text-slate-400">
              No incoming RFQs in your supplier inbox.
            </div>
          ) : (
            inboundRfqs.map((r) => (
              <div
                key={r.id}
                className="rounded-xl border border-slate-800 bg-navy-900 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-electric-400">
                      {r.rfq_group_code || `SRC-${r.id}`} · {r.breakdown_code}
                    </span>
                    <StatusBadge status={r.status} />
                    {r.urgency && <StatusBadge status={r.urgency} />}
                  </div>
                  <div className="text-base font-semibold text-white">
                    {r.quantity_requested}x {r.part_name}{" "}
                    <span className="font-mono text-xs text-slate-400">({r.part_sku})</span>
                  </div>
                  <div className="text-xs text-slate-400">
                    Requester: <span className="text-slate-200">{r.requester_factory_name}</span> · Machine:{" "}
                    {r.machine_name}
                  </div>
                  {r.notes && <div className="text-xs text-slate-300">Note: {r.notes}</div>}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {["RFQ_CREATED", "REQUESTED"].includes(r.status) ? (
                    <>
                      <button
                        onClick={() => {
                          setQuoteTarget(r);
                          setQuoteDecision("QUOTED");
                          setQuoteQty(r.quantity_requested);
                          setQuoteUnitPrice(String(r.agreed_unit_price ?? 15));
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-electric-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-electric-500"
                      >
                        <Send className="h-3.5 w-3.5" />
                        Submit Quotation
                      </button>
                      <button
                        onClick={() => {
                          setQuoteTarget(r);
                          setQuoteDecision("REJECTED");
                          setQuoteQty(0);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/15"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Decline
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() => navigate("/sourcing")}
                      className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200 hover:border-electric-500/50"
                    >
                      Manage in Sourcing Queue →
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Quotation Modal */}
      {quoteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/75 backdrop-blur-sm" onClick={() => setQuoteTarget(null)} />
          <form
            onSubmit={handleSubmitQuote}
            className="relative z-10 w-full max-w-lg rounded-2xl border border-slate-800 bg-navy-900 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <DollarSign className="h-4 w-4 text-electric-400" />
                {quoteDecision === "REJECTED" ? "Decline RFQ" : "Submit Supplier Quotation"}
              </h2>
              <button type="button" onClick={() => setQuoteTarget(null)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="text-xs text-slate-300">
              Part: <strong className="text-white">{quoteTarget.part_name}</strong> ({quoteTarget.part_sku}) ·
              Requested: {quoteTarget.quantity_requested}
            </div>

            {quoteDecision === "QUOTED" && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400">Available Qty</label>
                  <input
                    type="number"
                    min={1}
                    max={quoteTarget.quantity_requested}
                    required
                    value={quoteQty}
                    onChange={(e) => setQuoteQty(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400">Unit Price (USD)</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    required
                    value={quoteUnitPrice}
                    onChange={(e) => setQuoteUnitPrice(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400">Dispatch Readiness (mins)</label>
                  <input
                    type="number"
                    min={5}
                    required
                    value={quoteDispatchMins}
                    onChange={(e) => setQuoteDispatchMins(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400">Quote Validity (mins)</label>
                  <input
                    type="number"
                    min={15}
                    required
                    value={quoteValidMins}
                    onChange={(e) => setQuoteValidMins(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-xs text-white"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs text-slate-400">Commercial / Condition Notes</label>
              <textarea
                rows={2}
                value={quoteNotes}
                onChange={(e) => setQuoteNotes(e.target.value)}
                placeholder="Shelf-verified OEM seal; counter pickup or courier ready..."
                className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-xs text-white"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setQuoteTarget(null)}
                className="rounded-lg border border-slate-700 px-4 py-2 text-xs text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`rounded-lg px-4 py-2 text-xs font-semibold text-white ${
                  quoteDecision === "REJECTED"
                    ? "bg-rose-600 hover:bg-rose-500"
                    : "bg-electric-600 hover:bg-electric-500"
                }`}
              >
                {quoteDecision === "REJECTED" ? "Confirm Rejection" : "Submit Quotation"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
