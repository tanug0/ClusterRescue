import React, { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html, Line, OrbitControls } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import * as THREE from "three";
import { useTheme } from "../../context/ThemeContext";
import type { BreakdownRequest, MapNode, MatchCandidate } from "../../types";
import { ClusterFallbackSchematic, isWebGLAvailable, ThreeErrorBoundary } from "./WebGLFallback";

export type CameraPreset = "overview" | "focus_affected" | "focus_selected" | "top_down";

export interface ClusterDigitalTwinProps {
  nodes: MapNode[];
  selectedBreakdown: BreakdownRequest | null;
  selectedFactoryId: number | null;
  selectedCandidate: MatchCandidate | null;
  exactMatches: MatchCandidate[];
  potentialAlternatives: MatchCandidate[];
  incompatibleFactories: Array<{ supplier_factory_id?: number; supplier_factory_name: string }>;
  showIncompatible: boolean;
  sourcingStatusBySupplier: Record<number, string>;
  cameraPreset: CameraPreset;
  onSelectFactory: (factoryId: number) => void;
  onSelectCandidateByFactory: (factoryId: number) => void;
}

interface ProjectedNode {
  node: MapNode;
  position: [number, number, number];
  archetype: "CNC_PLANT" | "WAREHOUSE_HUB" | "FLUID_PRESS";
}

function projectFactoriesToClusterGrid(nodes: MapNode[]): ProjectedNode[] {
  if (nodes.length === 0) return [];
  const avgLat = nodes.reduce((acc, n) => acc + n.latitude, 0) / nodes.length;
  const avgLng = nodes.reduce((acc, n) => acc + n.longitude, 0) / nodes.length;

  let maxDelta = 0.02;
  for (const n of nodes) {
    maxDelta = Math.max(maxDelta, Math.abs(n.latitude - avgLat), Math.abs(n.longitude - avgLng));
  }

  const pts = nodes.map((n) => {
    const x = ((n.longitude - avgLng) / maxDelta) * 14.5;
    const z = -((n.latitude - avgLat) / maxDelta) * 10.5;
    return { node: n, x, z };
  });

  const minDist = 7.4;
  for (let iter = 0; iter < 45; iter++) {
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        const dx = pts[j].x - pts[i].x;
        const dz = pts[j].z - pts[i].z;
        const dist = Math.sqrt(dx * dx + dz * dz) || 0.01;
        if (dist < minDist) {
          const push = (minDist - dist) * 0.5;
          const nx = dx / dist;
          const nz = dz / dist;
          pts[i].x -= nx * push;
          pts[i].z -= nz * push;
          pts[j].x += nx * push;
          pts[j].z += nz * push;
        }
      }
    }
  }

  return pts.map(({ node, x, z }) => {
    const sec = node.industry_sector.toLowerCase();
    const archetype: ProjectedNode["archetype"] =
      sec.includes("motor") || sec.includes("plc") || sec.includes("sensor") || sec.includes("drives")
        ? "WAREHOUSE_HUB"
        : sec.includes("fluid") || sec.includes("valve") || sec.includes("packaging") || sec.includes("forging")
        ? "FLUID_PRESS"
        : "CNC_PLANT";
    return {
      node,
      position: [Number(x.toFixed(2)), 0, Number(z.toFixed(2))],
      archetype,
    };
  });
}

// Workflow statuses that represent confirmed/active recovery progression
const ANIMATED_WORKFLOW_STATUSES = new Set([
  "QUOTATION_SELECTED",
  "SUPPLIER_CONFIRMED",
  "ENGINEERING_APPROVED",
  "RESERVED",
  "DISPATCHED",
  "RECEIVED",
]);

const CONFIRMED_STATUSES = new Set([
  "SUPPLIER_CONFIRMED",
  "ENGINEERING_APPROVED",
  "RESERVED",
  "DISPATCHED",
  "RECEIVED",
]);

const CameraRig: React.FC<{
  preset: CameraPreset;
  affectedPos: [number, number, number] | null;
  selectedPos: [number, number, number] | null;
}> = ({ preset, affectedPos, selectedPos }) => {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const goalCamRef = useRef(new THREE.Vector3(0, 22, 22));
  const goalLookRef = useRef(new THREE.Vector3(0, 0, 0));
  const animatingRef = useRef(false);

  useEffect(() => {
    if (preset === "focus_affected" && affectedPos) {
      goalLookRef.current.set(affectedPos[0], 0.8, affectedPos[2]);
      goalCamRef.current.set(affectedPos[0] + 6.5, 8.8, affectedPos[2] + 9.2);
    } else if (preset === "focus_selected" && selectedPos) {
      goalLookRef.current.set(selectedPos[0], 0.8, selectedPos[2]);
      goalCamRef.current.set(selectedPos[0] + 6.5, 8.8, selectedPos[2] + 9.2);
    } else if (preset === "top_down") {
      goalLookRef.current.set(0, 0, 0);
      goalCamRef.current.set(0, 29, 4.5);
    } else {
      goalLookRef.current.set(0, 0, 0);
      goalCamRef.current.set(0, 22, 22);
    }
    animatingRef.current = true;
  }, [preset, affectedPos, selectedPos]);

  useFrame((_, delta) => {
    if (!animatingRef.current || !controlsRef.current) return;
    const step = Math.min(1, delta * 4.2);
    camera.position.lerp(goalCamRef.current, step);
    controlsRef.current.target.lerp(goalLookRef.current, step);
    controlsRef.current.update();
    if (
      camera.position.distanceTo(goalCamRef.current) < 0.08 &&
      controlsRef.current.target.distanceTo(goalLookRef.current) < 0.08
    ) {
      animatingRef.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      enableDamping
      dampingFactor={0.08}
      minDistance={7}
      maxDistance={42}
      maxPolarAngle={Math.PI / 2.25}
      onStart={() => {
        animatingRef.current = false;
      }}
    />
  );
};

const IndustrialRoadStrip: React.FC<{
  from: [number, number, number];
  to: [number, number, number];
  isDark: boolean;
}> = ({ from, to, isDark }) => {
  const { center, length, angle } = useMemo(() => {
    const dx = to[0] - from[0];
    const dz = to[2] - from[2];
    const len = Math.sqrt(dx * dx + dz * dz);
    return {
      center: [(from[0] + to[0]) / 2, 0.015, (from[2] + to[2]) / 2] as [number, number, number],
      length: len,
      angle: -Math.atan2(dz, dx),
    };
  }, [from, to]);

  return (
    <group position={center} rotation={[0, angle, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[length, 0.44]} />
        <meshStandardMaterial color={isDark ? "#141c2c" : "#94a3b8"} roughness={0.95} />
      </mesh>
      <mesh position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[length, 0.04]} />
        <meshStandardMaterial color={isDark ? "#334155" : "#e2e8f0"} roughness={0.9} />
      </mesh>
    </group>
  );
};

const SupplyCorridorArc: React.FC<{
  from: [number, number, number];
  to: [number, number, number];
  color: string;
  isSelected: boolean;
  shouldAnimate: boolean;
}> = ({ from, to, color, isSelected, shouldAnimate }) => {
  const pulseRef = useRef<THREE.Mesh | null>(null);

  const { curve, points } = useMemo(() => {
    const start = new THREE.Vector3(from[0], 1.15, from[2]);
    const end = new THREE.Vector3(to[0], 1.15, to[2]);
    const mid = start.clone().add(end).multiplyScalar(0.5);
    const dist = start.distanceTo(end);
    mid.y = Math.min(5.2, 1.8 + dist * 0.2);
    const bezier = new THREE.QuadraticBezierCurve3(start, mid, end);
    return {
      curve: bezier,
      points: bezier.getPoints(36).map((p) => [p.x, p.y, p.z] as [number, number, number]),
    };
  }, [from, to]);

  useFrame(({ clock }) => {
    if (!pulseRef.current || !shouldAnimate) return;
    const t = (clock.getElapsedTime() * 0.42) % 1;
    pulseRef.current.position.copy(curve.getPoint(t));
  });

  return (
    <group>
      <Line
        points={points}
        color={color}
        lineWidth={isSelected ? 3.2 : 1.5}
        transparent
        opacity={isSelected ? 0.95 : 0.45}
        dashed={!shouldAnimate}
        dashSize={0.45}
        gapSize={0.25}
      />
      {shouldAnimate && (
        <mesh ref={pulseRef}>
          <sphereGeometry args={[isSelected ? 0.22 : 0.15, 14, 14]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.0} />
        </mesh>
      )}
    </group>
  );
};

const FactoryCampus: React.FC<{
  projected: ProjectedNode;
  isAffected: boolean;
  isRecovered: boolean;
  isCritical: boolean;
  isSelected: boolean;
  candidateTier: "EXACT_MATCH" | "POTENTIAL_ALTERNATIVE" | "INCOMPATIBLE" | null;
  sourcingStatus: string | null;
  breakdownCode: string | null;
  breakdownPart: string | null;
  downtimeCostHr: number | null;
  isDark: boolean;
  onSelect: () => void;
}> = ({
  projected,
  isAffected,
  isRecovered,
  isCritical,
  isSelected,
  candidateTier,
  sourcingStatus,
  breakdownCode,
  breakdownPart,
  downtimeCostHr,
  isDark,
  onSelect,
}) => {
  const { node, position, archetype } = projected;
  const beaconRef = useRef<THREE.Mesh | null>(null);
  const machineRef = useRef<THREE.Mesh | null>(null);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (beaconRef.current && isAffected && isCritical) {
      const pulse = 0.65 + 0.45 * Math.sin(t * 2.8);
      const mat = beaconRef.current.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = pulse;
      beaconRef.current.scale.setScalar(0.95 + 0.1 * Math.sin(t * 2.8));
    }
    if (machineRef.current && isAffected) {
      const mat = machineRef.current.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = isCritical ? 0.45 + 0.4 * Math.sin(t * 2.8) : 0.4;
    }
  });

  const isConfirmed = Boolean(sourcingStatus && CONFIRMED_STATUSES.has(sourcingStatus));

  let ringColor = "#334155";
  if (isAffected) ringColor = "#ef4444";
  else if (isRecovered) ringColor = "#10b981";
  else if (isConfirmed) ringColor = "#06b6d4";
  else if (candidateTier === "EXACT_MATCH") ringColor = "#10b981";
  else if (candidateTier === "POTENTIAL_ALTERNATIVE") ringColor = "#f59e0b";
  else if (candidateTier === "INCOMPATIBLE") ringColor = "#64748b";
  else if (isSelected) ringColor = "#3b82f6";

  const rackUnits = Math.min(4, Math.max(1, Math.ceil(node.shared_units_available / 8)));
  const rackColor =
    node.shared_units_available === 0 || candidateTier === "INCOMPATIBLE"
      ? "#475569"
      : candidateTier === "EXACT_MATCH"
      ? "#10b981"
      : candidateTier === "POTENTIAL_ALTERNATIVE"
      ? "#f59e0b"
      : "#3b82f6";

  return (
    <group
      position={position}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      {/* Concrete Facility Pad */}
      <mesh receiveShadow position={[0, 0.05, 0]}>
        <boxGeometry args={[4.4, 0.1, 3.6]} />
        <meshStandardMaterial color={isDark ? "#11192c" : "#cbd5e1"} metalness={0.2} roughness={0.88} />
      </mesh>

      {/* Loading & Unloading Apron */}
      <mesh receiveShadow position={[0, 0.06, 1.55]}>
        <boxGeometry args={[2.2, 0.04, 0.55]} />
        <meshStandardMaterial color={isDark ? "#1e293b" : "#94a3b8"} roughness={0.9} />
      </mesh>

      {/* Status Perimeter Ring */}
      <mesh position={[0, 0.11, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[2.25, 2.42, 4]} />
        <meshStandardMaterial
          color={ringColor}
          emissive={ringColor}
          emissiveIntensity={isAffected || candidateTier === "EXACT_MATCH" || candidateTier === "POTENTIAL_ALTERNATIVE" || isSelected ? 0.65 : 0.12}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Distinct Campus Architecture */}
      {archetype === "CNC_PLANT" && (
        <group>
          <mesh castShadow receiveShadow position={[-0.65, 0.65, -0.35]}>
            <boxGeometry args={[2.2, 1.2, 1.8]} />
            <meshStandardMaterial color="#1e293b" metalness={0.45} roughness={0.62} />
          </mesh>
          {[-1.2, -0.6, 0.0].map((rx, idx) => (
            <mesh key={idx} position={[rx, 1.38, -0.35]} rotation={[0, 0, 0.35]}>
              <boxGeometry args={[0.45, 0.25, 1.75]} />
              <meshStandardMaterial color="#334155" metalness={0.5} roughness={0.5} />
            </mesh>
          ))}
          {/* Conveyor Line */}
          <mesh position={[0.45, 0.24, 0.85]}>
            <boxGeometry args={[1.1, 0.18, 0.36]} />
            <meshStandardMaterial color="#475569" metalness={0.6} roughness={0.4} />
          </mesh>
          {/* Affected / Active CNC Machine Bay */}
          <mesh ref={machineRef} position={[-0.65, 0.52, 0.92]} castShadow>
            <boxGeometry args={[1.1, 0.75, 0.75]} />
            <meshStandardMaterial
              color={isAffected ? "#991b1b" : isRecovered ? "#065f46" : "#2563eb"}
              emissive={isAffected ? "#ef4444" : isRecovered ? "#10b981" : "#1d4ed8"}
              emissiveIntensity={isAffected ? 0.75 : 0.2}
              metalness={0.55}
              roughness={0.35}
            />
          </mesh>
        </group>
      )}

      {archetype === "WAREHOUSE_HUB" && (
        <group>
          <mesh castShadow receiveShadow position={[-0.55, 0.85, -0.25]}>
            <boxGeometry args={[2.3, 1.6, 1.9]} />
            <meshStandardMaterial color="#1b263b" metalness={0.4} roughness={0.58} />
          </mesh>
          {[-1.1, -0.4, 0.3].map((dx, idx) => (
            <mesh key={idx} position={[dx, 0.42, 0.72]}>
              <boxGeometry args={[0.48, 0.62, 0.08]} />
              <meshStandardMaterial color="#0284c7" emissive="#0284c7" emissiveIntensity={0.2} />
            </mesh>
          ))}
          <mesh ref={machineRef} position={[-1.3, 0.4, 1.05]}>
            <boxGeometry args={[0.65, 0.65, 0.6]} />
            <meshStandardMaterial
              color={isAffected ? "#991b1b" : "#334155"}
              emissive={isAffected ? "#ef4444" : "#000000"}
              emissiveIntensity={isAffected ? 0.7 : 0}
            />
          </mesh>
        </group>
      )}

      {archetype === "FLUID_PRESS" && (
        <group>
          <mesh castShadow receiveShadow position={[-0.7, 0.62, -0.2]}>
            <boxGeometry args={[2.0, 1.15, 2.0]} />
            <meshStandardMaterial color="#1e293b" metalness={0.5} roughness={0.5} />
          </mesh>
          {/* Pump / Fluid Tanks */}
          {[-0.45, 0.25].map((tz, idx) => (
            <mesh key={idx} position={[0.62, 0.72, tz]} castShadow>
              <cylinderGeometry args={[0.3, 0.3, 1.3, 16]} />
              <meshStandardMaterial color="#475569" metalness={0.75} roughness={0.3} />
            </mesh>
          ))}
          {/* Valve / Press Manifold Bay */}
          <mesh ref={machineRef} position={[-0.7, 0.45, 1.05]}>
            <boxGeometry args={[0.95, 0.7, 0.6]} />
            <meshStandardMaterial
              color={isAffected ? "#991b1b" : "#334155"}
              emissive={isAffected ? "#ef4444" : "#0284c7"}
              emissiveIntensity={isAffected ? 0.7 : 0.12}
            />
          </mesh>
        </group>
      )}

      {/* Spare-Part Storage Rack Area */}
      <group position={[1.35, 0.1, 0.45]}>
        <mesh position={[0, 0.04, 0]}>
          <boxGeometry args={[1.05, 0.06, 1.5]} />
          <meshStandardMaterial color="#0f172a" />
        </mesh>
        {Array.from({ length: rackUnits }).map((_, i) => (
          <mesh key={i} position={[0, 0.22 + i * 0.26, 0]}>
            <boxGeometry args={[0.82, 0.18, 1.18]} />
            <meshStandardMaterial
              color={rackColor}
              emissive={rackColor}
              emissiveIntensity={candidateTier && candidateTier !== "INCOMPATIBLE" ? 0.4 : 0.12}
              metalness={0.4}
              roughness={0.45}
            />
          </mesh>
        ))}
      </group>

      {/* Status Beacon */}
      {(isAffected || isRecovered || (candidateTier && candidateTier !== "INCOMPATIBLE")) && (
        <mesh ref={beaconRef} position={[-0.65, 1.95, 0]}>
          <sphereGeometry args={[isAffected ? 0.22 : 0.14, 16, 16]} />
          <meshStandardMaterial
            color={ringColor}
            emissive={ringColor}
            emissiveIntensity={isAffected ? 0.95 : 0.55}
          />
        </mesh>
      )}

      {/* Technical Facility Label (color + explicit text) */}
      <Html position={[0, 2.25, 0]} center distanceFactor={19} zIndexRange={[10, 0]}>
        <div
          onClick={(e) => {
            e.stopPropagation();
            onSelect();
          }}
          className={`cursor-pointer select-none rounded-md border px-2 py-1 shadow-lg backdrop-blur-sm transition ${
            isAffected
              ? "border-rose-500/80 bg-navy-900/95 text-white"
              : isConfirmed
              ? "border-cyan-400/80 bg-navy-900/95 text-white"
              : candidateTier === "EXACT_MATCH"
              ? "border-emerald-500/80 bg-navy-900/95 text-white"
              : candidateTier === "POTENTIAL_ALTERNATIVE"
              ? "border-amber-500/80 bg-navy-900/95 text-white"
              : candidateTier === "INCOMPATIBLE"
              ? "border-slate-600 bg-navy-900/90 text-slate-400"
              : isSelected
              ? "border-electric-400 bg-navy-900/95 text-white"
              : "border-slate-700/80 bg-navy-900/90 text-slate-200 hover:border-slate-500"
          }`}
          style={{ minWidth: "126px", maxWidth: "168px" }}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="truncate text-[10px] font-bold leading-tight">
              {node.name.replace(" [SIM]", "")}
            </span>
            {node.is_simulated && (
              <span className="shrink-0 rounded border border-amber-500/40 bg-amber-500/15 px-1 font-mono text-[8px] text-amber-300">
                SIM
              </span>
            )}
          </div>
          <div className="mt-0.5 flex items-center justify-between font-mono text-[9px] text-slate-400">
            <span>{node.shared_units_available} spares</span>
            {candidateTier === "EXACT_MATCH" && (
              <span className="text-emerald-400 font-semibold">
                {isConfirmed ? "CONFIRMED" : "EXACT FIT"}
              </span>
            )}
            {candidateTier === "POTENTIAL_ALTERNATIVE" && (
              <span className="text-amber-300 font-semibold">
                {isConfirmed ? "CONFIRMED" : "ALT · ENG"}
              </span>
            )}
            {candidateTier === "INCOMPATIBLE" && (
              <span className="text-slate-400 font-semibold">INCOMPAT</span>
            )}
          </div>
          {isAffected && breakdownCode && (
            <div
              title={breakdownPart || undefined}
              className="mt-0.5 rounded bg-rose-500/20 border border-rose-500/40 px-1 py-0.5 font-mono text-[8px] text-rose-200"
            >
              {breakdownCode} · {selectedUrgencyLabel(downtimeCostHr)}
            </div>
          )}
        </div>
      </Html>
    </group>
  );
};

function selectedUrgencyLabel(cost: number | null): string {
  return cost ? `$${cost.toLocaleString()}/h` : "CRITICAL";
}

export const ClusterDigitalTwin: React.FC<ClusterDigitalTwinProps> = ({
  nodes,
  selectedBreakdown,
  selectedFactoryId,
  selectedCandidate,
  exactMatches,
  potentialAlternatives,
  incompatibleFactories,
  showIncompatible,
  sourcingStatusBySupplier,
  cameraPreset,
  onSelectFactory,
  onSelectCandidateByFactory,
}) => {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const webglOk = useMemo(() => isWebGLAvailable(), []);
  const projectedNodes = useMemo(() => projectFactoriesToClusterGrid(nodes), [nodes]);

  const positionByFactoryId = useMemo(() => {
    const map: Record<number, [number, number, number]> = {};
    for (const p of projectedNodes) {
      map[p.node.factory_id] = p.position;
    }
    return map;
  }, [projectedNodes]);

  const candidateTierByFactory = useMemo(() => {
    const map: Record<number, "EXACT_MATCH" | "POTENTIAL_ALTERNATIVE" | "INCOMPATIBLE"> = {};
    if (showIncompatible) {
      for (const inc of incompatibleFactories) {
        if (inc.supplier_factory_id) {
          map[inc.supplier_factory_id] = "INCOMPATIBLE";
        }
      }
    }
    for (const alt of potentialAlternatives) {
      map[alt.supplier_factory_id] = "POTENTIAL_ALTERNATIVE";
    }
    for (const ex of exactMatches) {
      map[ex.supplier_factory_id] = "EXACT_MATCH";
    }
    return map;
  }, [exactMatches, potentialAlternatives, incompatibleFactories, showIncompatible]);

  const affectedFactoryId = selectedBreakdown ? selectedBreakdown.factory_id : null;
  const affectedPos = affectedFactoryId ? positionByFactoryId[affectedFactoryId] || null : null;
  const selectedPos = selectedFactoryId ? positionByFactoryId[selectedFactoryId] || null : null;
  const isBreakdownRecovered = selectedBreakdown?.status === "RECOVERED";
  const isBreakdownCritical =
    selectedBreakdown?.urgency === "CRITICAL_LINE_DOWN" && !isBreakdownRecovered;

  const fallbackEl = (
    <ClusterFallbackSchematic
      nodes={nodes}
      selectedFactoryId={selectedFactoryId}
      affectedFactoryId={affectedFactoryId}
      candidateTiersByFactory={candidateTierByFactory}
      onSelectFactory={onSelectFactory}
    />
  );

  // Build supply corridor arcs for viable matches
  const activeArcs = useMemo(() => {
    if (!affectedPos) return [];
    const combined = [...exactMatches, ...potentialAlternatives];
    const seen = new Set<number>();
    const list: Array<{
      factoryId: number;
      from: [number, number, number];
      to: [number, number, number];
      color: string;
      isSelected: boolean;
      shouldAnimate: boolean;
    }> = [];

    for (const c of combined) {
      if (seen.has(c.supplier_factory_id)) continue;
      seen.add(c.supplier_factory_id);
      const fromPos = positionByFactoryId[c.supplier_factory_id];
      if (!fromPos) continue;
      const srcStatus = sourcingStatusBySupplier[c.supplier_factory_id];
      const shouldAnimate = Boolean(srcStatus && ANIMATED_WORKFLOW_STATUSES.has(srcStatus));
      const isConfirmed = Boolean(srcStatus && CONFIRMED_STATUSES.has(srcStatus));
      const isSel = selectedCandidate?.supplier_factory_id === c.supplier_factory_id;
      const color = isConfirmed
        ? "#06b6d4"
        : c.match_tier === "EXACT_MATCH"
        ? "#10b981"
        : "#f59e0b";
      list.push({
        factoryId: c.supplier_factory_id,
        from: fromPos,
        to: affectedPos,
        color,
        isSelected: isSel,
        shouldAnimate,
      });
    }
    return list;
  }, [
    affectedPos,
    exactMatches,
    potentialAlternatives,
    positionByFactoryId,
    sourcingStatusBySupplier,
    selectedCandidate,
  ]);

  // Build industrial road network spine connecting adjacent cluster plants
  const roadPairs = useMemo(() => {
    if (projectedNodes.length < 2) return [];
    const hub = affectedPos || projectedNodes[0].position;
    return projectedNodes
      .filter((p) => p.position[0] !== hub[0] || p.position[2] !== hub[2])
      .map((p) => ({
        key: `${p.node.factory_id}`,
        from: [p.position[0], 0, p.position[2]] as [number, number, number],
        to: [hub[0], 0, hub[2]] as [number, number, number],
      }));
  }, [projectedNodes, affectedPos]);

  if (!webglOk) return fallbackEl;

  return (
    <ThreeErrorBoundary fallback={fallbackEl}>
      <div className={`h-[480px] w-full ${isDark ? "bg-[#060a12]" : "bg-[#e8eef5]"}`}>
        <Canvas shadows dpr={[1, 1.5]} camera={{ position: [0, 22, 22], fov: 42 }}>
          <color attach="background" args={[isDark ? "#060a12" : "#e8eef5"]} />
          <fog attach="fog" args={[isDark ? "#060a12" : "#e8eef5", 30, 65]} />

          <ambientLight intensity={isDark ? 0.55 : 0.85} />
          <hemisphereLight args={[isDark ? "#60a5fa" : "#f8fafc", isDark ? "#0f172a" : "#94a3b8", isDark ? 0.45 : 0.6]} />
          <directionalLight
            position={[14, 22, 14]}
            intensity={isDark ? 1.35 : 1.5}
            castShadow
            shadow-mapSize={[1024, 1024]}
          />

          {/* Industrial Cluster Ground Plane & Calibrated Grid */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
            <planeGeometry args={[68, 56]} />
            <meshStandardMaterial color={isDark ? "#080d18" : "#dde6f0"} roughness={0.92} metalness={0.12} />
          </mesh>
          <gridHelper
            args={[48, 48, isDark ? "#1e293b" : "#94a3b8", isDark ? "#11192c" : "#cbd5e1"]}
            position={[0, 0, 0]}
          />

          {/* Internal Industrial Road Network */}
          {roadPairs.map((r) => (
            <IndustrialRoadStrip key={`road-${r.key}`} from={r.from} to={r.to} isDark={isDark} />
          ))}

          {/* Factory Campuses */}
          {projectedNodes.map((p) => {
            const fid = p.node.factory_id;
            const isAff = fid === affectedFactoryId && !isBreakdownRecovered;
            const isRec = fid === affectedFactoryId && isBreakdownRecovered;
            const tier = candidateTierByFactory[fid] || null;
            return (
              <FactoryCampus
                key={fid}
                projected={p}
                isAffected={isAff}
                isRecovered={isRec}
                isCritical={isBreakdownCritical}
                isSelected={fid === selectedFactoryId}
                candidateTier={tier}
                sourcingStatus={sourcingStatusBySupplier[fid] || null}
                breakdownCode={isAff && selectedBreakdown ? selectedBreakdown.request_code : null}
                breakdownPart={isAff && selectedBreakdown ? selectedBreakdown.part_name_requested : null}
                downtimeCostHr={isAff && selectedBreakdown ? selectedBreakdown.downtime_cost_per_hr : null}
                isDark={isDark}
                onSelect={() => {
                  onSelectFactory(fid);
                  if (tier && tier !== "INCOMPATIBLE") {
                    onSelectCandidateByFactory(fid);
                  }
                }}
              />
            );
          })}

          {/* Supply & Recovery Corridors */}
          {activeArcs.map((arc) => (
            <SupplyCorridorArc
              key={`arc-${arc.factoryId}`}
              from={arc.from}
              to={arc.to}
              color={arc.color}
              isSelected={arc.isSelected}
              shouldAnimate={arc.shouldAnimate}
            />
          ))}

          <CameraRig
            preset={cameraPreset}
            affectedPos={affectedPos}
            selectedPos={selectedPos}
          />
        </Canvas>
      </div>
    </ThreeErrorBoundary>
  );
};
