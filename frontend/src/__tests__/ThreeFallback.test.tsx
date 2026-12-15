import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { ClusterFallbackSchematic } from "../components/three/WebGLFallback";
import { ClusterDigitalTwin } from "../components/three/ClusterDigitalTwin";
import { PartInspector3D } from "../components/three/PartInspector3D";
import type { MapNode } from "../types";

const mockNodes: MapNode[] = [
  {
    factory_id: 1,
    name: "Apex Precision Components [SIM]",
    city: "Bhosari MIDC",
    state: "Maharashtra",
    industry_sector: "CNC Machining",
    latitude: 18.63,
    longitude: 73.84,
    verification_status: "VERIFIED",
    is_simulated: true,
    emergency_dispatch_available: true,
    shared_parts_count: 1,
    shared_units_available: 4,
    active_breakdowns_count: 1,
  },
  {
    factory_id: 2,
    name: "Zenith Auto Ancillaries [SIM]",
    city: "Chikhali",
    state: "Maharashtra",
    industry_sector: "Precision Turned Parts",
    latitude: 18.67,
    longitude: 73.81,
    verification_status: "VERIFIED",
    is_simulated: true,
    emergency_dispatch_available: true,
    shared_parts_count: 2,
    shared_units_available: 13,
    active_breakdowns_count: 0,
  },
];

describe("ClusterFallbackSchematic", () => {
  it("renders cluster nodes and triggers factory selection on click", () => {
    const onSelect = vi.fn();
    render(
      <ClusterFallbackSchematic
        nodes={mockNodes}
        selectedFactoryId={1}
        affectedFactoryId={1}
        candidateTiersByFactory={{ 2: "EXACT_MATCH" }}
        onSelectFactory={onSelect}
      />
    );
    expect(screen.getByText(/2D Technical Schematic Mode/i)).toBeInTheDocument();
    fireEvent.click(screen.getByText(/Zenith Auto Ancillaries/i));
    expect(onSelect).toHaveBeenCalledWith(2);
  });

  it("renders ClusterDigitalTwin and PartInspector3D cleanly in WebGL-less environments", () => {
    render(
      <div>
        <ClusterDigitalTwin
          nodes={mockNodes}
          selectedBreakdown={null}
          selectedFactoryId={1}
          selectedCandidate={null}
          exactMatches={[]}
          potentialAlternatives={[]}
          incompatibleFactories={[]}
          showIncompatible={false}
          sourcingStatusBySupplier={{}}
          cameraPreset="overview"
          onSelectFactory={vi.fn()}
          onSelectCandidateByFactory={vi.fn()}
        />
        <PartInspector3D
          categoryCode="BEARING"
          partName="SKF 6205-2RS"
          matchTier="EXACT_MATCH"
          specsSummary={[{ spec_key: "seal_type", candidate_display: "2RS" }]}
        />
      </div>
    );
    expect(screen.getByText(/2D Technical Schematic Mode/i)).toBeInTheDocument();
    expect(screen.getByText(/3D viewport unavailable/i)).toBeInTheDocument();
    expect(screen.getByText(/Illustrative model \(non-CAD\)/i)).toBeInTheDocument();
  });
});
