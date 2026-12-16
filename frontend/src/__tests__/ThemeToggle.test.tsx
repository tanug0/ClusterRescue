import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { ThemeProvider } from "../context/ThemeContext";
import { ThemeToggle } from "../components/ui/ThemeToggle";

describe("ThemeProvider & ThemeToggle", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove("dark", "light");
  });

  it("defaults to dark mode for first-time visitors and persists toggle to localStorage", () => {
    render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>
    );

    expect(document.documentElement).toHaveClass("dark");
    const btn = screen.getByRole("button", { name: /Switch to light mode/i });
    fireEvent.click(btn);

    expect(document.documentElement).toHaveClass("light");
    expect(document.documentElement).not.toHaveClass("dark");
    expect(localStorage.getItem("clusterrescue_theme")).toBe("light");

    const moonBtn = screen.getByRole("button", { name: /Switch to dark mode/i });
    fireEvent.click(moonBtn);
    expect(document.documentElement).toHaveClass("dark");
    expect(localStorage.getItem("clusterrescue_theme")).toBe("dark");
  });

  it("restores saved light theme from localStorage", () => {
    localStorage.setItem("clusterrescue_theme", "light");
    render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>
    );
    expect(document.documentElement).toHaveClass("light");
    expect(screen.getByRole("button", { name: /Switch to dark mode/i })).toBeInTheDocument();
  });
});
