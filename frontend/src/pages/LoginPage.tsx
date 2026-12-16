import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Cpu, Lock, Mail, Wrench } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { SimulatedBadge } from "../components/ui/Badges";
import { ThemeToggle } from "../components/ui/ThemeToggle";

const SIMULATED_DEMO_ACCOUNTS = [
  { label: "Apex Operator (Requester)", email: "operator@apex.sim", role: "FACTORY_OPERATOR" },
  { label: "Apex Maintenance Engineer", email: "engineer@apex.sim", role: "MAINTENANCE_ENGINEER" },
  { label: "Zenith Bearings (Supplier)", email: "supplier@zenith.sim", role: "SUPPLIER_MANAGER" },
  { label: "Bharat Motion (Supplier)", email: "supplier@bharat.sim", role: "SUPPLIER_MANAGER" },
  { label: "Platform Admin", email: "admin@clusterrescue.sim", role: "PLATFORM_ADMIN" },
];

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await login(email, password);
      navigate("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed");
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async (demoEmail: string) => {
    setLoading(true);
    setError(null);
    try {
      await login(demoEmail, "RescueDemo2027!");
      navigate("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Demo login failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-navy-950 flex flex-col justify-center px-4 py-12 relative">
      <div className="absolute top-4 right-4 sm:top-6 sm:right-6">
        <ThemeToggle />
      </div>
      <div className="mx-auto w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Brand & Value Panel */}
        <div className="lg:col-span-6 rounded-2xl border border-slate-800 bg-navy-900 p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-electric-600/20 border border-electric-500/40 text-electric-400">
                <Wrench className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-white tracking-tight">ClusterRescue</h1>
                <p className="text-xs font-medium text-electric-400">
                  Find the Part. Verify the Fit. Recover Production.
                </p>
              </div>
            </div>

            <h2 className="mt-8 text-2xl font-bold text-white leading-snug">
              Rapid Spare-Part Discovery & Technical Fit Verification for Manufacturing MSMEs
            </h2>
            <p className="mt-3 text-sm text-slate-400 leading-relaxed">
              Locate verified spare parts across nearby industrial clusters, audit deterministic
              parameter-level compatibility before dispatch, and coordinate supplier stock holds during
              critical machine breakdowns.
            </p>
          </div>

          <div className="mt-8 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                <Cpu className="h-4 w-4" />
                Simulated Benchmark Cluster
              </span>
              <SimulatedBadge />
            </div>
            <p className="mt-1.5 text-xs text-slate-400">
              Demo accounts below access clearly labeled simulated MSME facilities. Register your own
              factory to create live non-simulated records.
            </p>
            <div className="mt-3 grid grid-cols-1 gap-1.5">
              {SIMULATED_DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  disabled={loading}
                  onClick={() => void handleDemoLogin(acc.email)}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-navy-950/80 px-3 py-2 text-left text-xs hover:border-electric-500/50 hover:bg-navy-800 transition"
                >
                  <span className="font-medium text-slate-200">{acc.label}</span>
                  <span className="font-mono text-[10px] text-slate-400">{acc.email}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Sign-in Form */}
        <div className="lg:col-span-6 rounded-2xl border border-slate-800 bg-navy-900 p-8 flex flex-col justify-center">
          <h2 className="text-lg font-bold text-white">Sign in to Facility Console</h2>
          <p className="mt-1 text-xs text-slate-400">
            Access your plant inventory, breakdown queue, and supplier confirmations.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {error && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-200">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-300">Work Email</label>
              <div className="relative mt-1.5">
                <Mail className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="engineer@factory.com"
                  className="w-full rounded-lg border border-slate-700 bg-navy-950 pl-9 pr-3 py-2 text-sm text-white placeholder:text-slate-600 focus:border-electric-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">Password</label>
              <div className="relative mt-1.5">
                <Lock className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-slate-700 bg-navy-950 pl-9 pr-3 py-2 text-sm text-white placeholder:text-slate-600 focus:border-electric-500 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-electric-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-electric-500 disabled:opacity-50 transition"
            >
              {loading ? "Signing in..." : "Sign In"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-6 border-t border-slate-800 pt-5 text-center text-xs text-slate-400">
            New manufacturing facility?{" "}
            <Link to="/register" className="font-semibold text-electric-400 hover:text-electric-300">
              Register Factory Profile
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};
