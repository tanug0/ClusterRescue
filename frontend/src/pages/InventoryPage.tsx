import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Edit3,
  FileSpreadsheet,
  Lock,
  Package,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import { api } from "../api/client";
import type { CategorySchema, InventoryItem, SpecAttribute } from "../types";
import { SimulatedBadge, StatusBadge } from "../components/ui/Badges";

export const InventoryPage: React.FC = () => {
  const [scope, setScope] = useState<"own" | "network">("own");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [search, setSearch] = useState("");
  const [includeSimulated, setIncludeSimulated] = useState(true);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [schemas, setSchemas] = useState<CategorySchema[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Add / Edit Part Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [newSku, setNewSku] = useState("");
  const [newPartName, setNewPartName] = useState("");
  const [newCategory, setNewCategory] = useState("BEARING");
  const [newMfr, setNewMfr] = useState("");
  const [newMpn, setNewMpn] = useState("");
  const [newCondition, setNewCondition] = useState("NEW");
  const [newQty, setNewQty] = useState(1);
  const [newPrice, setNewPrice] = useState("");
  const [newVis, setNewVis] = useState("CLUSTER_PARTNERS");
  const [newSafety, setNewSafety] = useState(false);
  const [newLeadMins, setNewLeadMins] = useState(20);
  const [newZone, setNewZone] = useState("");
  const [specValues, setSpecValues] = useState<Record<string, string>>({});

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [inv, sch] = await Promise.all([
        api.listInventory({
          scope,
          category_code: categoryFilter || undefined,
          search: search || undefined,
          include_simulated: includeSimulated,
        }),
        schemas.length ? Promise.resolve(schemas) : api.getCategorySchemas(),
      ]);
      setItems(inv);
      if (!schemas.length) setSchemas(sch);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load inventory");
    } finally {
      setLoading(false);
    }
  }, [scope, categoryFilter, search, includeSimulated, schemas]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeSchema = schemas.find((s) => s.category_code === newCategory);

  const openCreateModal = () => {
    setEditingItem(null);
    setNewSku("");
    setNewPartName("");
    setNewCategory("BEARING");
    setNewMfr("");
    setNewMpn("");
    setNewCondition("NEW");
    setNewQty(1);
    setNewPrice("");
    setNewVis("CLUSTER_PARTNERS");
    setNewSafety(false);
    setNewLeadMins(20);
    setNewZone("");
    setSpecValues({});
    setModalOpen(true);
  };

  const openEditModal = (item: InventoryItem) => {
    setEditingItem(item);
    setNewSku(item.sku);
    setNewPartName(item.part_name);
    setNewCategory(item.category_code);
    setNewMfr(item.manufacturer || "");
    setNewMpn(item.manufacturer_part_no || "");
    setNewCondition(item.condition);
    setNewQty(item.quantity_on_hand);
    setNewPrice(item.unit_price_estimate !== null ? String(item.unit_price_estimate) : "");
    setNewVis(item.visibility_tier);
    setNewSafety(item.is_critical_safety_stock);
    setNewLeadMins(item.handling_lead_time_mins);
    setNewZone(item.warehouse_zone || "");
    const spMap: Record<string, string> = {};
    for (const sp of item.specs) {
      spMap[sp.spec_key] = sp.spec_value_raw;
    }
    setSpecValues(spMap);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const specs: SpecAttribute[] = Object.entries(specValues)
        .filter(([, val]) => val.trim().length > 0)
        .map(([spec_key, spec_value_raw]) => ({ spec_key, spec_value_raw }));

      if (editingItem) {
        await api.updateInventoryItem(editingItem.id, {
          part_name: newPartName,
          category_code: newCategory,
          manufacturer: newMfr || null,
          manufacturer_part_no: newMpn || null,
          condition: newCondition,
          quantity_on_hand: Number(newQty),
          unit_price_estimate: newPrice ? Number(newPrice) : null,
          visibility_tier: newVis,
          is_critical_safety_stock: newSafety,
          handling_lead_time_mins: Number(newLeadMins),
          warehouse_zone: newZone || null,
          specs,
        });
      } else {
        await api.createInventoryItem({
          sku: newSku,
          part_name: newPartName,
          category_code: newCategory,
          manufacturer: newMfr || null,
          manufacturer_part_no: newMpn || null,
          condition: newCondition,
          quantity_on_hand: Number(newQty),
          unit_price_estimate: newPrice ? Number(newPrice) : null,
          visibility_tier: newVis,
          is_critical_safety_stock: newSafety,
          handling_lead_time_mins: Number(newLeadMins),
          warehouse_zone: newZone || null,
          specs,
        });
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save spare part");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await api.deleteInventoryItem(id);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cannot delete item");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Industrial Spare Inventory</h1>
          <p className="mt-1 text-sm text-slate-400">
            Manage plant spare-part stock, operational readiness, technical specs, and partner visibility settings.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Link
            to="/inventory/upload"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-navy-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-slate-600 hover:text-white transition"
          >
            <FileSpreadsheet className="h-4 w-4 text-electric-400" />
            Bulk CSV / Excel Upload
          </Link>
          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-electric-600 px-4 py-2 text-xs font-semibold text-white hover:bg-electric-500 transition"
          >
            <Plus className="h-4 w-4" />
            Add Spare Part
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-xl border border-slate-800 bg-navy-900 p-4">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setScope("own")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              scope === "own"
                ? "bg-electric-600 text-white"
                : "bg-navy-950 text-slate-400 hover:text-white border border-slate-800"
            }`}
          >
            My Plant Inventory
          </button>
          <button
            onClick={() => setScope("network")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              scope === "network"
                ? "bg-electric-600 text-white"
                : "bg-navy-950 text-slate-400 hover:text-white border border-slate-800"
            }`}
          >
            Network Shared Catalog
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search SKU, part, MPN..."
              className="w-56 rounded-lg border border-slate-700 bg-navy-950 pl-8 pr-3 py-1.5 text-xs text-white focus:border-electric-500 focus:outline-none"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-lg border border-slate-700 bg-navy-950 px-3 py-1.5 text-xs text-white focus:border-electric-500 focus:outline-none"
          >
            <option value="">All Categories</option>
            {schemas.map((s) => (
              <option key={s.category_code} value={s.category_code}>
                {s.display_name}
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={includeSimulated}
              onChange={(e) => setIncludeSimulated(e.target.checked)}
              className="rounded border-slate-600 bg-navy-950 text-electric-600"
            />
            Include Simulated
          </label>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Inventory Table */}
      <div className="rounded-xl border border-slate-800 bg-navy-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-navy-950/90 text-slate-400 font-mono uppercase">
              <tr>
                <th className="px-4 py-3">SKU / MPN</th>
                <th className="px-4 py-3">Part & Operational State</th>
                {scope === "network" && <th className="px-4 py-3">Supplier Facility</th>}
                <th className="px-4 py-3">Key Specs</th>
                <th className="px-4 py-3">Stock (Avail / Held)</th>
                <th className="px-4 py-3">Visibility & Location</th>
                <th className="px-4 py-3">Updated</th>
                {scope === "own" && <th className="px-4 py-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                    Loading inventory ledger...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                    No inventory items match the selected filter.
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr key={item.id} className="hover:bg-navy-800/40 transition">
                    <td className="px-4 py-3 font-mono">
                      <div className="font-semibold text-electric-400">{item.sku}</div>
                      <div className="text-[11px] text-slate-500">{item.manufacturer_part_no || "—"}</div>
                    </td>
                    <td className="px-4 py-3 space-y-1">
                      <div className="font-medium text-slate-100 flex items-center gap-1.5">
                        <Package className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                        <span>{item.part_name}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge status={item.operational_state || "AVAILABLE"} />
                        <span className="text-[10px] text-slate-400">
                          {item.category_code} · {item.condition}
                        </span>
                      </div>
                    </td>
                    {scope === "network" && (
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="text-slate-200">{item.factory_name}</span>
                          {item.is_simulated && <SimulatedBadge />}
                        </div>
                        <div className="text-[11px] text-slate-500">{item.factory_city}</div>
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1 max-w-xs">
                        {item.specs.slice(0, 4).map((sp) => (
                          <span
                            key={sp.spec_key}
                            className="rounded border border-slate-700/80 bg-navy-950 px-1.5 py-0.5 font-mono text-[10px] text-slate-300"
                          >
                            {sp.spec_key}:{" "}
                            {sp.spec_value_num !== null && sp.spec_value_num !== undefined
                              ? `${sp.spec_value_num}${sp.unit_canonical ? ` ${sp.unit_canonical}` : ""}`
                              : sp.spec_value_text || sp.spec_value_raw}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums">
                      <span className="text-sm font-bold text-emerald-400">{item.quantity_available}</span>
                      <span className="text-slate-500"> / {item.quantity_reserved} held</span>
                      <div className="text-[10px] text-slate-500">
                        Total: {item.quantity_on_hand} {item.unit_of_measure}
                      </div>
                    </td>
                    <td className="px-4 py-3 space-y-1">
                      <div className="inline-flex items-center gap-1 rounded border border-slate-700 bg-navy-950 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                        {item.visibility_tier === "PRIVATE_INTERNAL" && <Lock className="h-2.5 w-2.5 text-amber-400" />}
                        {item.visibility_tier}
                      </div>
                      {item.warehouse_zone && (
                        <div className="text-[10px] text-slate-400 font-mono">{item.warehouse_zone}</div>
                      )}
                      {item.is_critical_safety_stock && (
                        <div className="flex items-center gap-1 text-[10px] text-amber-300">
                          <ShieldAlert className="h-3 w-3" /> Safety Stock
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-400">
                      {new Date(item.updated_at).toLocaleDateString()}
                    </td>
                    {scope === "own" && (
                      <td className="px-4 py-3 text-right space-x-1.5">
                        <button
                          onClick={() => openEditModal(item)}
                          title="Edit spare part"
                          className="rounded border border-slate-700/80 p-1.5 text-slate-400 hover:border-electric-500/50 hover:text-electric-300 transition"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => void handleDelete(item.id)}
                          title="Delete item"
                          className="rounded border border-slate-700/80 p-1.5 text-slate-400 hover:border-rose-500/50 hover:text-rose-300 transition"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Spare Part Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/75 backdrop-blur-sm" onClick={() => setModalOpen(false)} />
          <div className="relative z-10 w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-800 bg-navy-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <h2 className="text-lg font-bold text-white">
                {editingItem ? `Edit Spare Part — ${editingItem.sku}` : "Register Spare Part"}
              </h2>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300">SKU *</label>
                  <input
                    required
                    disabled={Boolean(editingItem)}
                    value={newSku}
                    onChange={(e) => setNewSku(e.target.value)}
                    placeholder="PLT-BRG-6205"
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-xs text-white disabled:opacity-60 focus:border-electric-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300">Category *</label>
                  <select
                    value={newCategory}
                    onChange={(e) => {
                      setNewCategory(e.target.value);
                      if (!editingItem) setSpecValues({});
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-xs text-white focus:border-electric-500 focus:outline-none"
                  >
                    {schemas.map((s) => (
                      <option key={s.category_code} value={s.category_code}>
                        {s.display_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-300">Part Name *</label>
                  <input
                    required
                    value={newPartName}
                    onChange={(e) => setNewPartName(e.target.value)}
                    placeholder="SKF Deep Groove Ball Bearing 6205-2RS1"
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-xs text-white focus:border-electric-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300">Manufacturer</label>
                  <input
                    value={newMfr}
                    onChange={(e) => setNewMfr(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300">Manufacturer Part No.</label>
                  <input
                    value={newMpn}
                    onChange={(e) => setNewMpn(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300">Quantity On Hand *</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={newQty}
                    onChange={(e) => setNewQty(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300">Condition</label>
                  <select
                    value={newCondition}
                    onChange={(e) => setNewCondition(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-xs text-white"
                  >
                    <option value="NEW">NEW</option>
                    <option value="REFURBISHED_TESTED">REFURBISHED_TESTED</option>
                    <option value="USED_SERVICEABLE">USED_SERVICEABLE</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300">Visibility Tier</label>
                  <select
                    value={newVis}
                    onChange={(e) => setNewVis(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-xs text-white"
                  >
                    <option value="NETWORK_PUBLIC">NETWORK_PUBLIC (Verified Cluster)</option>
                    <option value="CLUSTER_PARTNERS">CLUSTER_PARTNERS</option>
                    <option value="RFQ_ONLY">RFQ_ONLY (Match & RFQ Only)</option>
                    <option value="PRIVATE_INTERNAL">PRIVATE_INTERNAL (Hidden)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300">Unit Price Est. (USD)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={newPrice}
                    onChange={(e) => setNewPrice(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300">Pick/Pack Lead Time (mins)</label>
                  <input
                    type="number"
                    min={5}
                    value={newLeadMins}
                    onChange={(e) => setNewLeadMins(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300">Warehouse Bin (Private)</label>
                  <input
                    value={newZone}
                    onChange={(e) => setNewZone(e.target.value)}
                    placeholder="Rack C3"
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-amber-300">
                <input
                  type="checkbox"
                  checked={newSafety}
                  onChange={(e) => setNewSafety(e.target.checked)}
                  className="rounded border-slate-600 bg-navy-950"
                />
                Mark as critical line safety stock (triggers warning on external matching)
              </label>

              {activeSchema && (
                <div className="rounded-xl border border-slate-800 bg-navy-950/70 p-4">
                  <div className="text-xs font-semibold text-electric-400 mb-3">
                    Technical Specifications — {activeSchema.display_name}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {[...activeSchema.required_specs, ...activeSchema.optional_specs].map((sp) => (
                      <div key={sp.key}>
                        <label className="block text-[11px] text-slate-400">
                          {sp.label} {sp.unit ? `(${sp.unit})` : ""}
                        </label>
                        <input
                          value={specValues[sp.key] || ""}
                          onChange={(e) =>
                            setSpecValues({ ...specValues, [sp.key]: e.target.value })
                          }
                          placeholder={sp.unit ? `e.g. 25 ${sp.unit}` : "Enter value"}
                          className="mt-1 w-full rounded border border-slate-700 bg-navy-900 px-2.5 py-1.5 font-mono text-xs text-white"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-electric-600 px-4 py-2 text-xs font-semibold text-white hover:bg-electric-500 disabled:opacity-50"
                >
                  {saving ? "Saving..." : editingItem ? "Update Spare Part" : "Save Spare Part"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
