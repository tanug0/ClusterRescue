import React from "react";
import { AlertTriangle, Cpu, Factory, Layers } from "lucide-react";
import type { MapNode } from "../../types";

export function isWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext("webgl2") || canvas.getContext("webgl") || canvas.getContext("experimental-webgl"))
    );
  } catch {
    return false;
  }
}

interface BoundaryProps {
  fallback: React.ReactNode;
  children: React.ReactNode;
}

interface BoundaryState {
  hasError: boolean;
}

export class ThreeErrorBoundary extends React.Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { hasError: false };

  static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

export const ClusterFallbackSchematic: React.FC<{
  nodes: MapNode[];
  selectedFactoryId: number | null;
  affectedFactoryId: number | null;
  candidateTiersByFactory: Record<number, string>;
  onSelectFactory: (factoryId: number) => void;
}> = ({
  nodes,
  selectedFactoryId,
  affectedFactoryId,
  candidateTiersByFactory,
  onSelectFactory,
}) => (
  <div className="flex h-full min-h-[440px] flex-col justify-between rounded-xl border border-slate-800 bg-navy-950 p-5">
    <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
      <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
        <AlertTriangle className="h-4 w-4" />
        2D Technical Schematic Mode (WebGL context unavailable on this device)
      </div>
      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-400">
        <Layers className="h-3.5 w-3.5" /> {nodes.length} Cluster Nodes
      </span>
    </div>

    <div className="my-4 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
      {nodes.map((node) => {
        const isAffected = node.factory_id === affectedFactoryId;
        const tier = candidateTiersByFactory[node.factory_id];
        const isSelected = node.factory_id === selectedFactoryId;
        const borderCls = isAffected
          ? "border-rose-500/70 bg-rose-500/10"
          : tier === "EXACT_MATCH"
          ? "border-emerald-500/70 bg-emerald-500/10"
          : tier === "POTENTIAL_ALTERNATIVE"
          ? "border-amber-500/70 bg-amber-500/10"
          : isSelected
          ? "border-electric-500 bg-electric-600/15"
          : "border-slate-800 bg-navy-900";

        return (
          <button
            key={node.factory_id}
            type="button"
            onClick={() => onSelectFactory(node.factory_id)}
            className={`rounded-xl border p-3 text-left transition hover:border-electric-400 ${borderCls}`}
          >
            <div className="flex items-center justify-between gap-2">
              <Factory className="h-4 w-4 text-slate-300 shrink-0" />
              {node.is_simulated && (
                <span className="inline-flex items-center gap-1 font-mono text-[10px] text-amber-300">
                  <Cpu className="h-2.5 w-2.5" /> SIM
                </span>
              )}
            </div>
            <div className="mt-2 truncate text-xs font-semibold text-white">{node.name}</div>
            <div className="text-[11px] text-slate-400">{node.city}</div>
            <div className="mt-2 font-mono text-[11px] text-emerald-400">
              {node.shared_units_available} shared units
            </div>
          </button>
        );
      })}
    </div>

    <div className="text-[11px] text-slate-500">
      All backend matching, sourcing, and inspection controls remain fully operational.
    </div>
  </div>
);
