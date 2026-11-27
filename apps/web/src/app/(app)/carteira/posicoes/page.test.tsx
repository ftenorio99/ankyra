// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import PositionsPage from "./page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("../../../../server/positions/session-positions", () => ({
  loadSessionPositions: async () => ({ positions: [], updatedAt: null }),
}));

describe("Posições (SPEC-81 CA7)", () => {
  it("não tem link 'por quê?'", async () => {
    render(await PositionsPage());
    expect(
      screen.getByRole("heading", { level: 1, name: "Posições" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Por quê\?/ })).toBeNull();
  });
});
