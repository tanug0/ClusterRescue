import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw, Shield } from "lucide-react";
import { api } from "../api/client";
import type { AdminOverview, FactoryOut } from "../types";
import { SimulatedBadge, StatusBadge } from "../components/ui/Badges";

export const AdminPage: React.FC = () => {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [factories, setFactories] = useState<FactoryOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAdmin = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, facs] = await Promise.all([api.getAdminOverview(), api.listFactories(true)]);
      setOverview(ov);
      setFactories(facs);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load admin console");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAdmin();
  }, [loadAdmin]);

  const handleVerify = async (factoryId: number, status: string) => {
    try {
      await api.verifyFactory(factoryId, status);
      setNotice(`Factory #${factoryId} status updated to ${status}.`);
      await loadAdmin();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to update verification");
    }
  };

  const handleResetSeed = async () => {
    try {
      await api.resetSeed();
      setNotice("Simulated cluster benchmark records reset to clean baseline.");
      await loadAdmin();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Seed reset failed");
    }
  };

  if (loading) {
    return <div className="py-12 text-center text-sm text-slate-400">Loading platform governance...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2">
            <Shield className="h-6 w-6 text-electric-400" />
            Platform Administration
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Factory verification governance, deterministic category schemas, audit logs, and simulated
            dataset controls.
          </p>
        </div>
        <button
          onClick={() => void handleResetSeed()}
          className="inline-flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/25"
        >
          <RefreshCw className="h-4 w-4" />
          Reset Simulated Cluster Seed
        </button>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 p-3 text-xs text-emerald-200">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {overview && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="rounded-xl border border-slate-800 bg-navy-900 p-4">
            <div className="text-xs text-slate-400">Total Factories</div>
            <div className="mt-1 font-mono text-2xl font-bold text-white">{overview.total_factories}</div>
            <div className="text-[11px] text-amber-300">{overview.simulated_factories} simulated</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-navy-900 p-4">
            <div className="text-xs text-slate-400">Verified Active</div>
            <div className="mt-1 font-mono text-2xl font-bold text-emerald-400">
              {overview.verified_factories}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-navy-900 p-4">
            <div className="text-xs text-slate-400">Indexed Spare SKUs</div>
            <div className="mt-1 font-mono text-2xl font-bold text-white">
              {overview.total_inventory_items}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-navy-900 p-4">
            <div className="text-xs text-slate-400">Upload Batches</div>
            <div className="mt-1 font-mono text-2xl font-bold text-electric-400">
              {overview.total_upload_batches}
            </div>
          </div>
        </div>
      )}

      {/* Factory Governance Table */}
      <div className="rounded-xl border border-slate-800 bg-navy-900 overflow-hidden">
        <div className="border-b border-slate-800 px-5 py-3.5 text-sm font-semibold text-white">
          Registered Facilities & Verification Status
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-navy-950 text-slate-400 font-mono uppercase">
              <tr>
                <th className="px-4 py-3">Facility</th>
                <th className="px-4 py-3">Code & City</th>
                <th className="px-4 py-3">Provenance</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Governance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {factories.map((f) => (
                <tr key={f.id}>
                  <td className="px-4 py-3 font-medium text-white">{f.name}</td>
                  <td className="px-4 py-3 font-mono text-slate-400">
                    {f.registration_code} · {f.city}
                  </td>
                  <td className="px-4 py-3">
                    {f.is_simulated ? (
                      <SimulatedBadge />
                    ) : (
                      <span className="rounded border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                        LIVE FACTORY
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={f.verification_status} />
                  </td>
                  <td className="px-4 py-3 text-right space-x-2">
                    {!f.is_simulated && f.verification_status !== "VERIFIED" && (
                      <button
                        onClick={() => void handleVerify(f.id, "VERIFIED")}
                        className="rounded border border-emerald-500/40 px-2.5 py-1 text-emerald-300 hover:bg-emerald-500/15"
                      >
                        Verify
                      </button>
                    )}
                    {f.verification_status !== "SUSPENDED" && (
                      <button
                        onClick={() => void handleVerify(f.id, "SUSPENDED")}
                        className="rounded border border-rose-500/40 px-2.5 py-1 text-rose-300 hover:bg-rose-500/15"
                      >
                        Suspend
                      </button>
                    )}
                    {f.is_simulated && f.verification_status === "SUSPENDED" && (
                      <button
                        onClick={() => void handleVerify(f.id, "SIMULATED_DEMO")}
                        className="rounded border border-amber-500/40 px-2.5 py-1 text-amber-300 hover:bg-amber-500/15"
                      >
                        Restore Demo
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Audit Logs */}
      {overview && (
        <div className="rounded-xl border border-slate-800 bg-navy-900 p-5">
          <h3 className="text-sm font-semibold text-white mb-3">Recent Platform Audit Trail</h3>
          <div className="space-y-1.5 max-h-64 overflow-y-auto font-mono text-xs">
            {overview.recent_audit_logs.map((log) => (
              <div
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800/80 bg-navy-950/60 px-3 py-2"
              >
                <div>
                  <span className="text-electric-400">{log.action}</span>
                  <span className="ml-2 text-slate-400">
                    ({log.entity_type} #{log.entity_id})
                  </span>
                </div>
                <span className="text-[11px] text-slate-500">
                  {new Date(log.created_at).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
