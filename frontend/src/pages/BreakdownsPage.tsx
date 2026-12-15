import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertOctagon,
  ArrowRight,
  Cpu,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import { api } from "../api/client";
import type { BreakdownRequest, CategorySchema, RequiredSpecIn } from "../types";
import { StatusBadge } from "../components/ui/Badges";

export const BreakdownsPage: React.FC = () => {
  const navigate = useNavigate();
  const [breakdowns, setBreakdowns] = useState<BreakdownRequest[]>([]);
  const [schemas, setSchemas] = useState<CategorySchema[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [rawHint, setRawHint] = useState("");
  const [hintNote, setHintNote] = useState<string | null>(null);

  const [machineName, setMachineName] = useState("");
  const [machineModel, setMachineModel] = useState("");
  const [productionLine, setProductionLine] = useState("");
  const [partName, setPartName] = useState("");
  const [categoryCode, setCategoryCode] = useState("BEARING");
  const [mpnPref, setMpnPref] = useState("");
  const [qtyNeeded, setQtyNeeded] = useState(1);
  const [urgency, setUrgency] = useState("CRITICAL_LINE_DOWN");
  const [downtimeCost, setDowntimeCost] = useState(1400);
  const [radiusKm, setRadiusKm] = useState(60);
  const [allowAlternatives, setAllowAlternatives] = useState(true);
  const [notes, setNotes] = useState("");
  const [specInputs, setSpecInputs] = useState<Record<string, { val: string; mandatory: boolean }>>({});

  const loadData = async () => {
    setLoading(true);
    try {
      const [brks, sch] = await Promise.all([api.listBreakdowns(), api.getCategorySchemas()]);
      setBreakdowns(brks);
      setSchemas(sch);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load breakdowns");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const activeSchema = schemas.find((s) => s.category_code === categoryCode);

  const handleParseHint = async () => {
    if (!rawHint.trim()) return;
    try {
      const res = await api.parseHint(rawHint);
      if (res.suggested_category) setCategoryCode(res.suggested_category);
      if (res.suggested_mpn) setMpnPref(res.suggested_mpn);
      if (!partName) setPartName(rawHint.trim());
      const mapped: Record<string, { val: string; mandatory: boolean }> = {};
      for (const s of res.suggested_specs) {
        mapped[s.spec_key] = { val: s.spec_value_raw, mandatory: s.is_mandatory };
      }
      setSpecInputs(mapped);
      setHintNote(res.confidence_note);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Parser hint failed");
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const required_specs: RequiredSpecIn[] = Object.entries(specInputs)
        .filter(([, obj]) => obj.val.trim().length > 0)
        .map(([spec_key, obj]) => ({
          spec_key,
          spec_value_raw: obj.val.trim(),
          is_mandatory: obj.mandatory,
        }));

      const created = await api.createBreakdown({
        machine_name: machineName,
        machine_model: machineModel || null,
        production_line: productionLine || null,
        part_name_requested: partName,
        category_code: categoryCode,
        manufacturer_part_no_preferred: mpnPref || null,
        quantity_needed: Number(qtyNeeded),
        urgency,
        downtime_cost_per_hr: Number(downtimeCost),
        max_search_radius_km: Number(radiusKm),
        allow_alternatives: allowAlternatives,
        notes: notes || null,
        required_specs,
      });
      setModalOpen(false);
      navigate(`/breakdowns/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create breakdown");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Breakdown & Spare-Part Requests</h1>
          <p className="mt-1 text-sm text-slate-400">
            Log machine breakdowns, specify required engineering parameters, and launch deterministic part matching.
          </p>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-2 rounded-lg bg-electric-600 px-4 py-2 text-xs font-semibold text-white hover:bg-electric-500 transition"
        >
          <Plus className="h-4 w-4" />
          Report Machine Breakdown
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4">
        {loading ? (
          <div className="py-12 text-center text-sm text-slate-400">Loading breakdown requests...</div>
        ) : breakdowns.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-navy-900 p-8 text-center text-sm text-slate-400">
            No breakdowns reported yet. Click "Report Machine Breakdown" to start a recovery search.
          </div>
        ) : (
          breakdowns.map((b) => (
            <div
              key={b.id}
              className="rounded-xl border border-slate-800 bg-navy-900 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:border-slate-700 transition"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-electric-400">{b.request_code}</span>
                  <StatusBadge status={b.urgency} />
                  <StatusBadge status={b.status} />
                  <span className="rounded bg-navy-950 border border-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                    {b.category_code}
                  </span>
                </div>
                <div className="text-base font-semibold text-white flex items-center gap-2">
                  <AlertOctagon className="h-4 w-4 text-rose-400 shrink-0" />
                  <span>{b.machine_name}</span>
                  <span className="text-slate-500 font-normal">· Needs</span>
                  <span className="text-electric-300">
                    {b.quantity_needed}x {b.part_name_requested}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {b.required_specs.map((sp) => (
                    <span
                      key={sp.id}
                      className="rounded border border-slate-700/80 bg-navy-950 px-2 py-0.5 font-mono text-[11px] text-slate-300"
                    >
                      {sp.spec_key}: {sp.spec_value_num ?? sp.spec_value_text}{" "}
                      {sp.unit_canonical || ""}
                      {sp.is_mandatory ? " *" : ""}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-4 shrink-0">
                <div className="text-right font-mono">
                  <div className="text-xs text-slate-400">Downtime Cost</div>
                  <div className="text-sm font-bold text-amber-300 tabular-nums">
                    {b.currency} {b.downtime_cost_per_hr.toLocaleString()}/hr
                  </div>
                </div>
                <Link
                  to={`/breakdowns/${b.id}`}
                  className="inline-flex items-center gap-2 rounded-lg bg-electric-600 px-4 py-2 text-xs font-semibold text-white hover:bg-electric-500 transition"
                >
                  Discover & Verify Fit
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Create Breakdown Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/75 backdrop-blur-sm" onClick={() => setModalOpen(false)} />
          <div className="relative z-10 w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-800 bg-navy-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <h2 className="text-lg font-bold text-white">Report Machine Breakdown & Spare Requirement</h2>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Optional Deterministic Part-Name Interpreter */}
            <div className="mt-4 rounded-xl border border-electric-500/30 bg-electric-600/10 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-electric-300">
                <Sparkles className="h-4 w-4" />
                Assisted Part-Name Interpreter (Non-Certifying Spec Extraction)
              </div>
              <div className="mt-2 flex gap-2">
                <input
                  value={rawHint}
                  onChange={(e) => setRawHint(e.target.value)}
                  placeholder='Try: "6205-2RS deep groove bearing" or "5.5 kW 415V 3-Ph 1450 RPM B3 motor"'
                  className="flex-1 rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-xs text-white focus:border-electric-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleParseHint()}
                  className="rounded-lg bg-electric-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-electric-500"
                >
                  Extract Specs
                </button>
              </div>
              {hintNote && (
                <p className="mt-2 flex items-center gap-1.5 text-[11px] text-amber-300">
                  <Cpu className="h-3.5 w-3.5 shrink-0" />
                  {hintNote}
                </p>
              )}
            </div>

            <form onSubmit={handleCreate} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300">Machine / Asset Name *</label>
                  <input
                    required
                    value={machineName}
                    onChange={(e) => setMachineName(e.target.value)}
                    placeholder="CNC Turning Center #4"
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300">Production Line</label>
                  <input
                    value={productionLine}
                    onChange={(e) => setProductionLine(e.target.value)}
                    placeholder="Line A"
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300">Spare Part Needed *</label>
                  <input
                    required
                    value={partName}
                    onChange={(e) => setPartName(e.target.value)}
                    placeholder="Deep Groove Ball Bearing 6205-2RS"
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300">Category *</label>
                  <select
                    value={categoryCode}
                    onChange={(e) => {
                      setCategoryCode(e.target.value);
                      setSpecInputs({});
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-xs text-white"
                  >
                    {schemas.map((s) => (
                      <option key={s.category_code} value={s.category_code}>
                        {s.display_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300">Preferred MPN</label>
                  <input
                    value={mpnPref}
                    onChange={(e) => setMpnPref(e.target.value)}
                    placeholder="6205-2RS1"
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300">Machine Model</label>
                  <input
                    value={machineModel}
                    onChange={(e) => setMachineModel(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300">Quantity Needed *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={qtyNeeded}
                    onChange={(e) => setQtyNeeded(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300">Urgency *</label>
                  <select
                    value={urgency}
                    onChange={(e) => setUrgency(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-xs text-white"
                  >
                    <option value="CRITICAL_LINE_DOWN">CRITICAL LINE DOWN</option>
                    <option value="HIGH_DEGRADED">HIGH DEGRADED</option>
                    <option value="PLANNED_MAINTENANCE">PLANNED MAINTENANCE</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300">Downtime Cost / Hr (USD)</label>
                  <input
                    type="number"
                    min={0}
                    value={downtimeCost}
                    onChange={(e) => setDowntimeCost(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300">Max Search Radius (km)</label>
                  <input
                    type="number"
                    min={5}
                    max={500}
                    value={radiusKm}
                    onChange={(e) => setRadiusKm(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-xs text-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-300">Failure Context / Maintenance Notes</label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Coolant exposure, shaft wear, mounting constraints..."
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>

              {activeSchema && (
                <div className="rounded-xl border border-slate-800 bg-navy-950/70 p-4">
                  <div className="text-xs font-semibold text-electric-400 mb-3">
                    Required Technical Specifications — {activeSchema.display_name}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {[...activeSchema.required_specs, ...activeSchema.optional_specs].map((sp) => {
                      const cur = specInputs[sp.key] || { val: "", mandatory: true };
                      return (
                        <div key={sp.key}>
                          <div className="flex items-center justify-between">
                            <label className="text-[11px] text-slate-300">
                              {sp.label} {sp.unit ? `(${sp.unit})` : ""}
                            </label>
                            <label className="text-[10px] text-slate-400 flex items-center gap-1">
                              <input
                                type="checkbox"
                                checked={cur.mandatory}
                                onChange={(e) =>
                                  setSpecInputs({
                                    ...specInputs,
                                    [sp.key]: { ...cur, mandatory: e.target.checked },
                                  })
                                }
                              />
                              Mandatory
                            </label>
                          </div>
                          <input
                            value={cur.val}
                            onChange={(e) =>
                              setSpecInputs({
                                ...specInputs,
                                [sp.key]: { ...cur, val: e.target.value },
                              })
                            }
                            placeholder={sp.unit ? `e.g. 25 ${sp.unit}` : "Value"}
                            className="mt-1 w-full rounded border border-slate-700 bg-navy-900 px-2.5 py-1.5 font-mono text-xs text-white"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                <label className="inline-flex items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={allowAlternatives}
                    onChange={(e) => setAllowAlternatives(e.target.checked)}
                  />
                  Include potential engineering alternatives (separated from exact matches)
                </label>

                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-lg bg-electric-600 px-4 py-2 text-xs font-semibold text-white hover:bg-electric-500 disabled:opacity-50"
                  >
                    {submitting ? "Creating..." : "Create & Run Matching"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
