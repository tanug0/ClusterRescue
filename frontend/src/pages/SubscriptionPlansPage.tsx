import React, { useState } from "react";
import { Check, Info, Layers } from "lucide-react";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";

const PROPOSED_PLANS: Array<{
  code: "STARTER" | "GROWTH" | "ENTERPRISE";
  name: string;
  priceMonthly: string;
  feeNote: string;
  audience: string;
  features: string[];
}> = [
  {
    code: "STARTER",
    name: "Starter",
    priceMonthly: "$0 / mo (Proposed)",
    feeNote: "Illustrative pilot tier",
    audience: "Single-plant MSMEs joining a local industrial cluster",
    features: [
      "Basic factory profile & verification onboarding",
      "Up to 100 spare-part SKUs with visibility controls",
      "Deterministic specification discovery & 3D inspection",
      "Direct availability confirmation requests",
    ],
  },
  {
    code: "GROWTH",
    name: "Growth",
    priceMonthly: "$149 / mo (Proposed)",
    feeNote: "Illustrative 1.5% coordination fee on completed transfers",
    audience: "High-uptime machining & assembly plants",
    features: [
      "Unlimited spare-part catalog + Pandas Excel/CSV cleaning",
      "Operational stock alerts (low stock & stale data detection)",
      "Multi-supplier RFQ batching & quotation comparison matrix",
      "Engineering sign-off gates & atomic stock-hold tracking",
    ],
  },
  {
    code: "ENTERPRISE",
    name: "Enterprise",
    priceMonthly: "Custom (Proposed)",
    feeNote: "Illustrative cluster-wide deployment pricing",
    audience: "Multi-plant groups, OEM parks & cluster associations",
    features: [
      "Multi-factory tenant & role governance",
      "Cluster-wide verification & audit compliance logs",
      "Custom category specification & tolerance rule schemas",
      "ERP/CMMS integration adapters (planned roadmap)",
    ],
  },
];

export const SubscriptionPlansPage: React.FC = () => {
  const { user, refreshMe } = useAuth();
  const [saving, setSaving] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const currentPlan = user?.factory?.selected_plan || "STARTER";

  const handleSelectPlan = async (planCode: "STARTER" | "GROWTH" | "ENTERPRISE") => {
    if (!user?.factory) return;
    setSaving(planCode);
    setNotice(null);
    setError(null);
    try {
      await api.selectPlan(user.factory.id, planCode);
      await refreshMe();
      setNotice(`Demonstration plan updated to ${planCode} (no billing or payment processed).`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to update plan selection");
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2">
          <Layers className="h-6 w-6 text-electric-400" />
          Proposed B2B Subscription Plans
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Illustrative SaaS packaging for manufacturing clusters and spare-part suppliers.
        </p>
      </div>

      <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 flex items-start gap-3 text-xs text-amber-100">
        <Info className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
        <div>
          <strong>Proposed / Illustrative Model Only:</strong> All prices, limits, and transaction fees shown below are proposed SaaS concepts for evaluation. ClusterRescue does not claim active paying customers, live billing, or processed payments.
        </div>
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

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {PROPOSED_PLANS.map((plan) => {
          const isActive = currentPlan === plan.code;
          return (
            <div
              key={plan.code}
              className={`rounded-2xl border p-6 flex flex-col justify-between transition ${
                isActive
                  ? "border-electric-500 bg-electric-600/10"
                  : "border-slate-800 bg-navy-900"
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-bold text-white">{plan.name}</h2>
                  {isActive && (
                    <span className="rounded border border-electric-500/40 bg-electric-500/20 px-2 py-0.5 font-mono text-[10px] text-electric-300">
                      DEMO ACTIVE
                    </span>
                  )}
                </div>
                <div className="mt-3 font-mono text-2xl font-bold text-white">{plan.priceMonthly}</div>
                <div className="mt-1 text-[11px] text-amber-300">{plan.feeNote}</div>
                <p className="mt-3 text-xs text-slate-400">{plan.audience}</p>

                <ul className="mt-5 space-y-2.5 text-xs text-slate-200">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <Check className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-6 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  disabled={!user?.factory || isActive || saving === plan.code}
                  onClick={() => void handleSelectPlan(plan.code)}
                  className={`w-full rounded-lg py-2.5 text-xs font-semibold transition ${
                    isActive
                      ? "bg-slate-800 text-slate-400 cursor-default"
                      : "bg-electric-600 text-white hover:bg-electric-500 disabled:opacity-50"
                  }`}
                >
                  {!user?.factory
                    ? "Sign in with a Factory Account"
                    : isActive
                    ? "Selected Demo Tier"
                    : saving === plan.code
                    ? "Updating..."
                    : `Select ${plan.name} (Demo)`}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
