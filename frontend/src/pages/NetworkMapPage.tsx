import React, { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { MapPin, Navigation } from "lucide-react";
import { api } from "../api/client";
import type { BreakdownRequest, NetworkMapData } from "../types";
import { SimulatedBadge } from "../components/ui/Badges";

export const NetworkMapPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialBrk = searchParams.get("breakdown_id");
  const [selectedBreakdownId, setSelectedBreakdownId] = useState<number | null>(
    initialBrk ? Number(initialBrk) : null
  );
  const [includeSimulated, setIncludeSimulated] = useState(true);
  const [breakdowns, setBreakdowns] = useState<BreakdownRequest[]>([]);
  const [mapData, setMapData] = useState<NetworkMapData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    api.listBreakdowns().then(setBreakdowns).catch(() => {});
  }, []);

  useEffect(() => {
    api
      .getNetworkMap(selectedBreakdownId, includeSimulated)
      .then(setMapData)
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load network map"));
  }, [selectedBreakdownId, includeSimulated]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;
    const map = L.map(mapContainerRef.current, {
      center: [18.68, 73.85],
      zoom: 11,
    });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 18,
    }).addTo(map);
    layerGroupRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Update markers & arcs whenever mapData changes
  useEffect(() => {
    const map = mapInstanceRef.current;
    const group = layerGroupRef.current;
    if (!map || !group || !mapData) return;

    group.clearLayers();
    const bounds: L.LatLngExpression[] = [];

    for (const node of mapData.nodes) {
      const pos: L.LatLngExpression = [node.latitude, node.longitude];
      bounds.push(pos);
      const hasBrk = node.active_breakdowns_count > 0;
      const color = hasBrk ? "#EF4444" : node.is_simulated ? "#F59E0B" : "#3B82F6";

      const marker = L.circleMarker(pos, {
        radius: hasBrk ? 10 : 8,
        color,
        fillColor: color,
        fillOpacity: 0.85,
        weight: 2,
      });

      marker.bindPopup(
        `<div style="font-family: Inter, sans-serif; color: #0f172a; min-width: 190px;">
          <div style="font-weight: 700; font-size: 13px;">${node.name}</div>
          <div style="font-size: 11px; color: #475569;">${node.city}, ${node.state}</div>
          <div style="margin-top: 6px; font-size: 11px;">
            <strong>Shared Units:</strong> ${node.shared_units_available} (${node.shared_parts_count} SKUs)<br/>
            <strong>Emergency Dispatch:</strong> ${node.emergency_dispatch_available ? "Yes" : "Standard"}<br/>
            <strong>Record Type:</strong> ${node.is_simulated ? "SIMULATED" : "LIVE"}
          </div>
        </div>`
      );
      marker.addTo(group);
    }

    for (const arc of mapData.candidate_arcs) {
      const lineColor = arc.match_tier === "EXACT_MATCH" ? "#10B981" : "#F59E0B";
      const poly = L.polyline(
        [
          [arc.from_lat, arc.from_lng],
          [arc.to_lat, arc.to_lng],
        ],
        {
          color: lineColor,
          weight: arc.match_tier === "EXACT_MATCH" ? 3.5 : 2.5,
          dashArray: arc.match_tier === "EXACT_MATCH" ? undefined : "6 6",
          opacity: 0.9,
        }
      );
      poly.bindTooltip(
        `${arc.supplier_name}: ${arc.distance_km} km (~${arc.estimated_total_recovery_mins} min) · ${arc.match_tier}`
      );
      poly.addTo(group);
    }

    if (bounds.length > 0) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [36, 36] });
    }
  }, [mapData]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Industrial Network Map</h1>
          <p className="mt-1 text-sm text-slate-400">
            Geospatial cluster view powered by OpenStreetMap & Leaflet showing verified factories and
            candidate spare-part supply corridors.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedBreakdownId ?? ""}
            onChange={(e) => setSelectedBreakdownId(e.target.value ? Number(e.target.value) : null)}
            className="rounded-lg border border-slate-700 bg-navy-900 px-3 py-2 text-xs text-white"
          >
            <option value="">All Cluster Factories (No Arc Overlay)</option>
            {breakdowns.map((b) => (
              <option key={b.id} value={b.id}>
                {b.request_code} — {b.part_name_requested}
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={includeSimulated}
              onChange={(e) => setIncludeSimulated(e.target.checked)}
            />
            Show Simulated Nodes
          </label>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 rounded-2xl border border-slate-800 bg-navy-900 overflow-hidden">
          <div ref={mapContainerRef} className="h-[520px] w-full" />
          <div className="flex flex-wrap items-center gap-5 border-t border-slate-800 px-4 py-2.5 text-[11px] text-slate-400">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> Active Breakdown
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-electric-500" /> Live Factory
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Simulated Factory
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-0.5 w-4 bg-emerald-500" /> Exact Match Corridor
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-0.5 w-4 border-t-2 border-dashed border-amber-400" /> Alternative Corridor
            </span>
          </div>
        </div>

        <div className="lg:col-span-4 space-y-3 max-h-[565px] overflow-y-auto pr-1">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <Navigation className="h-3.5 w-3.5 text-electric-400" />
            Cluster Facilities ({mapData?.nodes.length ?? 0})
          </div>
          {mapData?.nodes.map((n) => (
            <div key={n.factory_id} className="rounded-xl border border-slate-800 bg-navy-900 p-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="font-semibold text-sm text-white truncate">{n.name}</div>
                {n.is_simulated && <SimulatedBadge />}
              </div>
              <div className="flex items-center gap-1 text-xs text-slate-400">
                <MapPin className="h-3 w-3 text-electric-400" />
                {n.city}, {n.state}
              </div>
              <div className="text-[11px] text-slate-400">{n.industry_sector}</div>
              <div className="pt-1 flex items-center justify-between font-mono text-[11px]">
                <span className="text-emerald-400">{n.shared_units_available} shared units</span>
                <span className="text-slate-500">
                  {n.emergency_dispatch_available ? "Emergency Ready" : "Standard Hours"}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
