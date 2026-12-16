import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Building2 } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { ThemeToggle } from "../components/ui/ThemeToggle";

export const RegisterFactoryPage: React.FC = () => {
  const { registerFactory } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [form, setForm] = useState({
    full_name: "",
    email: "",
    password: "",
    role: "FACTORY_OPERATOR",
    factory_name: "",
    registration_code: "",
    industry_sector: "Precision Machining & Fabrication",
    city: "",
    state: "",
    address: "",
    latitude: "18.6450",
    longitude: "73.8250",
    operating_hours: "08:00-20:00 Mon-Sat",
    emergency_dispatch_available: true,
    default_downtime_cost_per_hr: "1100",
    currency: "USD",
    contact_phone: "",
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await registerFactory({
        ...form,
        latitude: Number(form.latitude),
        longitude: Number(form.longitude),
        default_downtime_cost_per_hr: Number(form.default_downtime_cost_per_hr),
      });
      navigate("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-navy-950 px-4 py-10">
      <div className="mx-auto max-w-3xl rounded-2xl border border-slate-800 bg-navy-900 p-6 sm:p-8">
        <div className="flex items-center justify-between gap-4">
          <Link to="/login" className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Sign In
          </Link>
          <ThemeToggle />
        </div>

        <div className="mt-4 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-electric-600/20 border border-electric-500/40 text-electric-400">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white">Register Manufacturing Facility</h1>
            <p className="text-xs text-slate-400">
              Creates a live non-simulated factory profile (`is_simulated=false`) in the recovery cluster.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300">Your Full Name</label>
              <input
                required
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white focus:border-electric-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">Work Email</label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white focus:border-electric-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">Password (min 8 chars)</label>
              <input
                type="password"
                required
                minLength={8}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white focus:border-electric-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">Primary Role</label>
              <select
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white focus:border-electric-500 focus:outline-none"
              >
                <option value="FACTORY_OPERATOR">Factory Operator</option>
                <option value="MAINTENANCE_ENGINEER">Maintenance Engineer</option>
                <option value="SUPPLIER_MANAGER">Supplier / Stores Manager</option>
              </select>
            </div>
          </div>

          <hr className="border-slate-800" />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300">Factory / Plant Name</label>
              <input
                required
                value={form.factory_name}
                onChange={(e) => setForm({ ...form, factory_name: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white focus:border-electric-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">Registration / GST / Plant Code</label>
              <input
                required
                placeholder="MSME-PLT-209"
                value={form.registration_code}
                onChange={(e) => setForm({ ...form, registration_code: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-sm text-white focus:border-electric-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">Industry Sector</label>
              <input
                required
                value={form.industry_sector}
                onChange={(e) => setForm({ ...form, industry_sector: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white focus:border-electric-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">Contact Phone</label>
              <input
                required
                value={form.contact_phone}
                onChange={(e) => setForm({ ...form, contact_phone: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white focus:border-electric-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">City / Industrial Zone</label>
              <input
                required
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white focus:border-electric-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">State / Region</label>
              <input
                required
                value={form.state}
                onChange={(e) => setForm({ ...form, state: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white focus:border-electric-500 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-300">Street / Plot Address</label>
              <input
                required
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white focus:border-electric-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">Latitude (WGS84)</label>
              <input
                type="number"
                step="0.0001"
                required
                value={form.latitude}
                onChange={(e) => setForm({ ...form, latitude: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-sm text-white focus:border-electric-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">Longitude (WGS84)</label>
              <input
                type="number"
                step="0.0001"
                required
                value={form.longitude}
                onChange={(e) => setForm({ ...form, longitude: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-sm text-white focus:border-electric-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">Default Downtime Cost / Hr (USD)</label>
              <input
                type="number"
                min={0}
                value={form.default_downtime_cost_per_hr}
                onChange={(e) => setForm({ ...form, default_downtime_cost_per_hr: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-sm text-white focus:border-electric-500 focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-2 pt-5">
              <input
                id="emg"
                type="checkbox"
                checked={form.emergency_dispatch_available}
                onChange={(e) => setForm({ ...form, emergency_dispatch_available: e.target.checked })}
                className="h-4 w-4 rounded border-slate-600 bg-navy-950 text-electric-600"
              />
              <label htmlFor="emg" className="text-xs text-slate-300">
                Emergency runner / counter dispatch enabled
              </label>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-electric-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-electric-500 disabled:opacity-50 transition"
          >
            {loading ? "Registering Facility..." : "Complete Factory Onboarding"}
          </button>
        </form>
      </div>
    </div>
  );
};
