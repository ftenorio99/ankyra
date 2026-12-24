// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import MappingReviewPage from "./page";

vi.mock("../../../../server/open-finance/session-investments", () => ({
  loadSessionInvestmentsReview: vi.fn(async () => []),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

afterEach(cleanup);

describe("página de revisão de mapeamento", () => {
  it("o link de voltar tem só a seta para a esquerda", async () => {
    render(await MappingReviewPage());
    const back = screen.getByRole("link", {
      name: "← Voltar para a Carteira",
    });
    expect(back).toHaveAttribute("href", "/carteira");
    expect(back.textContent).toBe("← Voltar para a Carteira");
  });
});
