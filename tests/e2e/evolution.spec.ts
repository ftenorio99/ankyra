import { expect, test } from "@playwright/test";
import { signIn } from "./helpers/auth";
import {
  removeMonthlyReturns,
  seedMonthlyReturns,
} from "./helpers/monthly-returns";
import { clearSignInRateLimit } from "./helpers/rate-limit";
import { todayCivilDate } from "./helpers/selic";

/**
 * Mês da janela (RN-18) no relógio do dia: o do último mês fechado, contado a
 * partir de nov/2026; antes disso, `null` (a janela ainda não começou).
 */
function windowMonthToday(): number | null {
  const [year, month] = todayCivilDate().split("-").map(Number) as [
    number,
    number,
  ];
  // Meses entre out/2026 (ponto-base) e o último mês fechado.
  const sinceBase = (year - 2026) * 12 + (month - 1) - 10;
  if (sinceBase < 0) return null;
  return Math.min(sinceBase + 1, 36);
}

// Devolve a base como estava para os outros arquivos do e2e.
test.afterEach(async () => {
  await removeMonthlyReturns();
});

test("evolução: janela do dia, sem retornos mensais e referências por seletor (CA15)", async ({
  page,
}) => {
  // Os arquivos anteriores já entraram: zera o limite de tentativas antes de entrar.
  await clearSignInRateLimit();
  await signIn(page);
  await seedMonthlyReturns();

  await page.goto("/evolucao");
  await expect(page).toHaveTitle("Evolução · Ankyra");
  const month = windowMonthToday();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    month === null
      ? "A janela começa em nov 2026."
      : `Mês ${month} de 36. Julgamento em nov 2029.`,
  );
  await expect(page.getByText("valores de exemplo")).toHaveCount(0);
  // Os retornos semeados vão até out/2026: a janela ainda não tem retorno mensal completo.
  if (month !== null) {
    await expect(
      page.getByText(
        "Faltam retornos mensais da janela. O gráfico volta depois da próxima atualização dos dados.",
      ),
    ).toBeVisible();
  }

  const portfolio = page
    .getByText("Carteira Âncora", { exact: true })
    .locator("..");
  await expect(portfolio).toContainText("11,3% a.a.");

  // Marca na janela: some se a página recarregar.
  await page.evaluate(() => {
    (window as unknown as { marker: boolean }).marker = true;
  });
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await page.getByText("Desde mai 2022", { exact: true }).click();
  await page.getByText("Bruto", { exact: true }).click();
  await expect(portfolio).toContainText("13,5% a.a.");
  expect(requests).toEqual([]);
  expect(
    await page.evaluate(
      () => (window as unknown as { marker?: boolean }).marker,
    ),
  ).toBe(true);
});

test("evolução: sem sessão vai para /entrar, sem mostrar valores (CA16)", async ({
  page,
}) => {
  await page.goto("/evolucao");
  await expect(page).toHaveURL(/\/entrar/);
  await expect(page.getByText("% a.a.")).toHaveCount(0);
  await expect(page.getByText(/Mês \d+ de 36/)).toHaveCount(0);
});
