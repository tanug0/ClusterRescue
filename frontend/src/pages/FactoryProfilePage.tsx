import React, { useEffect, useState } from "react";
import { Building2, Save, ShieldCheck } from "lucide-react";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { SimulatedBadge, StatusBadge } from "../components/ui/Badges";

export const FactoryProfilePage: React.FC = () => {
  const { user, refreshMe } = useAuth();
  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [sector, setSector] = useState("");
  const [city, setCity] = useState("");
  const [stateVal, setStateVal] = useState("");
  const [hours, setHours] = useState("");
  const [costHr, setCostHr] = useState(1200);
  const [emergency, setEmergency] = useState(true);
  const [lat, setLat] = useState(18.63);
  const [lng, setLng] = useState(73.84);

  useEffect(() => {
    if (user?.factory) {
      setName(user.factory.name);
      setSector(user.factory.industry_sector);
      setCity(user.factory.city);
      setStateVal(user.factory.state);
      setHours(user.factory.operating_hours);
      setCostHr(user.factory.default_downtime_cost_per_hr);
      setEmergency(user.factory.emergency_dispatch_available);
      setLat(user.factory.latitude);
      setLng(user.factory.longitude);
    }
  }, [user]);

  if (!user?.factory) {
    return (
      <div className="rounded-xl border border-slate-800 bg-navy-900 p-8 text-sm text-slate-400">
        Platform administrator accounts are not bound to an individual factory profile.
      </div>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user.factory) return;
    setSaving(true);
    setMsg(null);
    setErr(null);
    try {
      await api.updateFactory(user.factory.id, {
        name,
        industry_sector: sector,
        city,
        state: stateVal,
        operating_hours: hours,
        default_downtime_cost_per_hr: Number(costHr),
        emergency_dispatch_available: emergency,
        latitude: Number(lat),
        longitude: Number(lng),
      });
      await refreshMe();
      setMsg("Factory profile updated.");
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Failed to save factory profile");
    } finally {
      setSaving(false);
    }
  };

  const handleRequestVerification = async () => {
    if (!user.factory) return;
    setVerifying(true);
    setMsg(null);
    setErr(null);
    try {
      await api.requestVerification(user.factory.id);
      await refreshMe();
      setMsg("Verification request submitted for platform admin review.");
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Verification request failed");
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Factory Profile & Verification</h1>
          <p className="mt-1 text-sm text-slate-400">
            Configure facility coordinates, shift hours, inventory trust posture, and verification status.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status={user.factory.verification_status} />
          {user.factory.is_simulated && <SimulatedBadge />}
        </div>
      </div>

      {/* Verification Status Card */}
      <div className="rounded-2xl border border-slate-800 bg-navy-900 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <ShieldCheck className="h-4 w-4 text-electric-400" />
            Facility Verification & Trust Status
          </div>
          <p className="text-xs text-slate-400">
            {user.factory.is_simulated
              ? "This is a simulated demo facility (SIMULATED_DEMO). Simulated records are never marked as genuinely verified."
              : user.factory.verification_status === "VERIFIED"
              ? "Facility is verified to exchange spare parts across the industrial cluster."
              : user.factory.verification_status === "VERIFICATION_PENDING"
              ? "Verification submitted. Awaiting administrator approval in Admin Console."
              : "Facility is currently unverified. Submit for verification to participate in external spare-part matching."}
          </p>
        </div>
        {!user.factory.is_simulated && user.factory.verification_status === "UNVERIFIED" && (
          <button
            type="button"
            disabled={verifying}
            onClick={() => void handleRequestVerification()}
            className="shrink-0 rounded-lg bg-electric-600 px-4 py-2 text-xs font-semibold text-white hover:bg-electric-500 disabled:opacity-50"
          >
            {verifying ? "Submitting..." : "Submit for Verification"}
          </button>
        )}
      </div>

      <form onSubmit={handleSave} className="rounded-2xl border border-slate-800 bg-navy-900 p-6 space-y-4">
        {msg && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-200">
            {msg}
          </div>
        )}
        {err && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
            {err}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-400">
          <span className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-electric-400" />
            Registration Code: <span className="text-white">{user.factory.registration_code}</span>
          </span>
          <span>
            Demo Tier: <strong className="text-electric-400">{user.factory.selected_plan || "STARTER"}</strong>
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs text-slate-400">Factory Name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400">Industry Sector</label>
            <input
              value={sector}
              onChange={(e) => setSector(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400">Operating Hours</label>
            <input
              value={hours}
              onChange={(e) => setHours(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400">City / Industrial Belt</label>
            <input
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400">State</label>
            <input
              value={stateVal}
              onChange={(e) => setStateVal(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400">Latitude</label>
            <input
              type="number"
              step="0.0001"
              value={lat}
              onChange={(e) => setLat(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400">Longitude</label>
            <input
              type="number"
              step="0.0001"
              value={lng}
              onChange={(e) => setLng(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400">Default Downtime Cost / Hr (USD)</label>
            <input
              type="number"
              value={costHr}
              onChange={(e) => setCostHr(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-sm text-white"
            />
          </div>
          <div className="flex items-center gap-2 pt-5">
            <input
              id="emg-prof"
              type="checkbox"
              checked={emergency}
              onChange={(e) => setEmergency(e.target.checked)}
            />
            <label htmlFor="emg-prof" className="text-xs text-slate-300">
              Emergency dispatch gate available
            </label>
          </div>
        </div>

        <div className="pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-electric-600 px-4 py-2 text-xs font-semibold text-white hover:bg-electric-500 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {saving ? "Saving..." : "Save Profile Changes"}
          </button>
        </div>
      </form>
    </div>
  );
};
