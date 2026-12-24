import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  addMonths,
  type Competence,
  currentClassWeights,
  loadMethodology,
  type Position,
  riskBreakdown,
  riskCovariance,
} from "@ankyra/core";
import { loadReturns } from "../../packages/core/test/fixtures/reference";
import { signIn } from "./helpers/auth";
import {
  removeMonthlyReturns,
  seedMonthlyReturns,
} from "./helpers/monthly-returns";

// --background dos dois temas (DESIGN.md).
const BACKGROUND = { light: "rgb(255, 255, 255)", dark: "rgb(18, 18, 18)" };

async function setTheme(page: Page, value: "dark" | "light") {
  const { hostname } = new URL(page.url());
  await page
    .context()
    .addCookies([{ name: "theme", value, domain: hostname, path: "/" }]);
  await page.reload();
}

const row = (page: Page, name: string | RegExp) =>
  page.getByRole("group", { name });

/** Grava BOVA11 R$ 1.000 e LFTS11 R$ 3.000, partindo da lista vazia. */
async function savePositions(page: Page) {
  await page.goto("/carteira/posicoes");
  await expect(page.getByText("Nenhuma posição informada.")).toBeVisible();
  await test.step("grava BOVA11 R$ 1.000 e LFTS11 R$ 3.000", async () => {
    await row(page, "Posição 1").getByLabel("Código").fill("BOVA11");
    await row(page, "BOVA11")
      .getByLabel("Valor", { exact: true })
      .fill("1.000,00");
    await page.getByRole("button", { name: "Adicionar posição" }).click();
    await row(page, "Posição 2").getByLabel("Código").fill("LFTS11");
    await row(page, "LFTS11")
      .getByLabel("Valor", { exact: true })
      .fill("3.000,00");
    await page.getByRole("button", { name: "Salvar posições" }).click();
    await expect(page.getByText("Posições salvas.")).toBeVisible();
  });
}

async function clearPositions(page: Page) {
  const response = await page.request.put("/api/posicoes", {
    data: { positions: [] },
  });
  expect(response.ok()).toBe(true);
}

/** Fração em percentual com duas casas, como a seção de risco mostra. */
function twoDecimals(fraction: number): string {
  const percent = Math.round(fraction * 10000) / 100;
  if (percent === 0) return "0%";
  return Number.isInteger(percent)
    ? `${percent}%`
    : `${percent.toFixed(2).replace(".", ",")}%`;
}

/** Mês anterior ao de hoje em São Paulo: o `fim` da Carteira (RN-03). */
function previousCompetence(now: Date): Competence {
  const current = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  }).format(now);
  return addMonths(current as Competence, -1);
}

/** Esperado do CA14, calculado pelo núcleo a partir de `dados_v1.csv` (sem valor digitado). */
function expectedCurrentRisk() {
  const methodology = loadMethodology(
    JSON.parse(
      readFileSync(
        resolve(__dirname, "../../config/metodologia-v1.json"),
        "utf-8",
      ),
    ),
  );
  const positions: Position[] = [
    {
      code: "BOVA11",
      assetClass: "IBOV",
      mapping: "automatic",
      valueCents: 100_000,
      updatedAt: "2026-11-10",
    },
    {
      code: "LFTS11",
      assetClass: "CDI",
      mapping: "automatic",
      valueCents: 300_000,
      updatedAt: "2026-11-10",
    },
  ];
  const weights = currentClassWeights(positions)!;
  const covariance = riskCovariance(
    loadReturns(),
    previousCompetence(new Date()),
  )!;
  const { shares, volatility } = riskBreakdown(
    weights,
    covariance,
    methodology,
  )!;
  return {
    shares: [shares.anchorInflation, shares.brazil, shares.world].map(
      twoDecimals,
    ) as [string, string, string],
    volatility: `${twoDecimals(volatility)} a.a.`,
  };
}

/** Partes de Âncora e Inflação, Brasil e Mundo, e a volatilidade. */
async function expectRisk(
  page: Page,
  shares: [string, string, string],
  volatility: string,
) {
  const labels = ["Âncora e Inflação", "Brasil", "Mundo"];
  for (const [i, label] of labels.entries()) {
    await expect(
      page.getByRole("img", {
        name: `${label}: ${shares[i]} de contribuição para a oscilação`,
        exact: true,
      }),
    ).toBeAttached();
  }
  await expect(page.getByText(volatility)).toBeVisible();
}

test("carteira: gravar posições e ver o total e o peso dos blocos (CA13)", async ({
  page,
}) => {
  await signIn(page);
  await savePositions(page);

  await page.goto("/carteira");
  for (const theme of ["light", "dark"] as const) {
    await test.step(`tema ${theme}`, async () => {
      await setTheme(page, theme);
      expect(
        await page.evaluate(
          () => getComputedStyle(document.body).backgroundColor,
        ),
      ).toBe(BACKGROUND[theme]);
      await expect(page.getByText("R$ 4.000,00").first()).toBeVisible();
      await expect(page.getByText(/^25% · alvo /)).toBeVisible();
      const brazil = page.getByRole("button", { name: /Brasil/ });
      await brazil.click();
      await expect(page.getByText("BOVA11")).toBeVisible();
      await expect(page.getByText("R$ 1.000,00 · 25%")).toBeVisible();
      await brazil.click();
    });
  }

  await test.step("limpa as posições para os outros testes", () =>
    clearPositions(page));
});

test("risco: com retornos gravados, a divisão usa os pesos atuais (CA14, RN-19)", async ({
  page,
}) => {
  await seedMonthlyReturns();
  try {
    await signIn(page);
    await savePositions(page);
    await page.goto("/carteira");
    for (const theme of ["light", "dark"] as const) {
      await test.step(`tema ${theme}`, async () => {
        await setTheme(page, theme);
        expect(
          await page.evaluate(
            () => getComputedStyle(document.body).backgroundColor,
          ),
        ).toBe(BACKGROUND[theme]);
        await expect(
          page.getByText(
            "Com os pesos atuais da sua carteira, de onde vem a oscilação.",
          ),
        ).toBeVisible();
        const expected = expectedCurrentRisk();
        await expectRisk(page, expected.shares, expected.volatility);
        await expect(page.getByText(/mais de 70% do risco/)).toBeVisible();
      });
    }
  } finally {
    await clearPositions(page);
    await removeMonthlyReturns();
  }
});

test("risco: sem retornos gravados, mostra a referência e o motivo (CA15, RN-19)", async ({
  page,
}) => {
  await signIn(page);
  try {
    await savePositions(page);
    await page.goto("/carteira");
    await expectRisk(page, ["6%", "43%", "51%"], "3,7% a.a.");
    await expect(
      page.getByText(
        "Faltam retornos mensais desde jan 2012 para calcular com os pesos da sua carteira.",
      ),
    ).toBeVisible();
    await expect(page.getByText(/mais de 70% do risco/)).toHaveCount(0);
  } finally {
    await clearPositions(page);
  }
});

test("risco: sem sessão, a Carteira redireciona para a entrada (CA16)", async ({
  page,
}) => {
  await page.goto("/carteira");
  await expect(page).toHaveURL(/\/entrar/);
  await expect(page.getByText("De onde vem o risco")).toHaveCount(0);
});
