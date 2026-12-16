import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { E2E_USER, signIn } from "./helpers/auth";
import {
  clearOpenFinanceAccounts,
  seedFinancesScenario,
} from "./helpers/open-finance";
import { clearSignInRateLimit } from "./helpers/rate-limit";

/**
 * Tela Finanças (SPEC-118): estado e alertas de RN-30 com cenários semeados no
 * banco do e2e (sem rede), os links de Hoje e da Carteira e a acessibilidade
 * do estado Atenção nos dois temas.
 */

const DAY = 24 * 60 * 60 * 1000;
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

/** "DD/MM" da data civil de São Paulo deslocada em dias. */
function dayMonth(offsetDays: number): string {
  const [, month, day] = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .format(new Date(Date.now() + offsetDays * DAY))
    .split("-");
  return `${day}/${month}`;
}

/** Competência corrente de São Paulo por extenso curto ("dez 2026"). */
function currentCompetence(): string {
  const months = [
    "jan",
    "fev",
    "mar",
    "abr",
    "mai",
    "jun",
    "jul",
    "ago",
    "set",
    "out",
    "nov",
    "dez",
  ];
  const [year, month] = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  })
    .format(new Date())
    .split("-");
  return `${months[Number(month) - 1]} ${year}`;
}

async function setTheme(page: Page, value: "dark" | "light") {
  const { hostname } = new URL(page.url());
  await page
    .context()
    .addCookies([{ name: "theme", value, domain: hostname, path: "/" }]);
}

/**
 * Tab até o link com `href` e devolve se o foco ficou visível. Se não chegar,
 * o erro cita a página e o último elemento focado.
 */
async function tabTo(page: Page, href: string, path: string): Promise<boolean> {
  let last = "nenhum";
  for (let step = 0; step < 80; step++) {
    await page.keyboard.press("Tab");
    const info = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el) return null;
      const style = getComputedStyle(el);
      return {
        href: el.getAttribute("href"),
        tag: el.tagName.toLowerCase(),
        text: (el.textContent ?? "").trim().slice(0, 40),
        outline: style.outlineStyle !== "none" && style.outlineWidth !== "0px",
      };
    });
    if (info) last = `<${info.tag}> href=${info.href ?? "-"} "${info.text}"`;
    if (info?.href === href) return info.outline;
  }
  throw new Error(
    `o Tab não chegou a ${href} em ${path}; último foco: ${last}`,
  );
}

test.beforeEach(async ({ page }) => {
  await clearSignInRateLimit();
  await clearOpenFinanceAccounts(E2E_USER.email);
  await signIn(page);
});

test.afterEach(async () => {
  await clearOpenFinanceAccounts(E2E_USER.email);
});

test("Incompleto sem conexão leva à conexão na Carteira (CA13, CA17)", async ({
  page,
}) => {
  await page.goto("/financas");
  await expect(
    page.getByRole("heading", { level: 1, name: "Incompleto." }),
  ).toBeVisible();
  await expect(
    page.getByText("Nenhuma conexão de Open Finance."),
  ).toBeVisible();
  await page.getByRole("link", { name: /Conectar uma instituição/ }).click();
  await expect(page).toHaveURL(/\/carteira#open-finance$/);
  await expect(
    page.getByRole("heading", { name: "Open Finance" }),
  ).toBeVisible();
});

test("Estável com a fatura a vencer como alerta informativo (CA17)", async ({
  page,
}) => {
  await seedFinancesScenario(E2E_USER.email, "stable");
  await page.goto("/financas");
  await expect(
    page.getByRole("heading", { level: 1, name: "Estável." }),
  ).toBeVisible();
  await expect(
    page.getByText(`Fatura de cartão a vencer em ${dayMonth(10)}.`),
  ).toBeVisible();
  await expect(page.getByText("R$ 10.000,00")).toBeVisible();
});

test("Atenção com o alerta mais grave, os demais em lista e sem violação WCAG nos dois temas (CA17, CA18)", async ({
  page,
}) => {
  await seedFinancesScenario(E2E_USER.email, "attention");
  await page.goto("/financas");
  await expect(
    page.getByRole("heading", { level: 1, name: "Atenção." }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "O caixa disponível não cobre as obrigações vencidas e próximas: faltam R$ 4.400,00.",
    ),
  ).toBeVisible();
  const competence = currentCompetence();
  // A lista de alertas fica na abertura (a navegação também é uma lista).
  const opening = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { level: 1 }) });
  await expect(opening.getByRole("listitem")).toHaveText([
    `As saídas de ${competence} passam as entradas em R$ 1.000,00.`,
    "1 cartão usa 80% ou mais do limite.",
    `As parcelas dos empréstimos somam 30% das entradas de ${competence}.`,
    `Fatura de cartão a vencer em ${dayMonth(5)}.`,
  ]);
  // A vencer: a parcela vencida antes da fatura próxima, e o total.
  const due = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "A vencer" }) });
  await expect(
    due.getByText(`Crédito pessoal · vencida em ${dayMonth(-3)}`),
  ).toBeVisible();
  await expect(due.getByText("R$ 5.400,00")).toBeVisible();

  for (const theme of ["light", "dark"] as const) {
    await setTheme(page, theme);
    await page.goto("/financas");
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    const { violations } = await new AxeBuilder({ page })
      .withTags(WCAG_TAGS)
      .analyze();
    expect(
      violations.map((violation) => violation.id),
      `/financas no tema ${theme}`,
    ).toEqual([]);
  }
});

test("recursos pendentes: cada seção mostra a sua linha e o último conjunto válido (CA14)", async ({
  page,
}) => {
  await seedFinancesScenario(E2E_USER.email, "resources-pending");
  await page.goto("/financas");
  const cards = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Cartões" }) });
  await expect(
    cards.getByText("A conexão não autorizou a leitura de cartões."),
  ).toBeVisible();
  const loans = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Empréstimos" }) });
  await expect(
    loans.getByText(/^Empréstimos não atualizados na última tentativa\./),
  ).toBeVisible();
  await expect(loans.getByText("Crédito pessoal")).toBeVisible();
  await expect(
    page.getByText("Transações ainda não sincronizadas."),
  ).toBeVisible();
});

test("links Finanças em Hoje e na Carteira, por Tab e com foco visível (CA15)", async ({
  page,
}) => {
  for (const path of ["/", "/carteira"]) {
    await page.goto(path);
    await expect(page.locator('a[href="/financas"]').first()).toBeVisible();
    // Ponto de partida conhecido: nenhum elemento focado.
    await page.evaluate(() =>
      (document.activeElement as HTMLElement | null)?.blur(),
    );
    expect(
      await tabTo(page, "/financas", path),
      `foco visível em ${path}`,
    ).toBe(true);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/financas$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
});
