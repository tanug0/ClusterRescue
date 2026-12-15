import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { MatchTierBadge, SimulatedBadge, StatusBadge } from "../components/ui/Badges";

describe("ClusterRescue UI Badges", () => {
  it("renders SimulatedBadge explicitly", () => {
    render(<SimulatedBadge />);
    expect(screen.getByText(/Simulated/i)).toBeInTheDocument();
  });

  it("renders distinct tier labels for Exact Match vs Potential Alternative", () => {
    render(
      <div>
        <MatchTierBadge tier="EXACT_MATCH" />
        <MatchTierBadge tier="POTENTIAL_ALTERNATIVE" />
      </div>
    );
    expect(screen.getByText(/Exact Specification Match/i)).toBeInTheDocument();
    expect(screen.getByText(/Potential Alternative — Engineer Review/i)).toBeInTheDocument();
  });

  it("formats status badges legibly", () => {
    render(<StatusBadge status="CRITICAL_LINE_DOWN" />);
    expect(screen.getByText(/CRITICAL LINE DOWN/i)).toBeInTheDocument();
  });
});
