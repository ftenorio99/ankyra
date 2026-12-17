import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers/auth";
import { clearSignInRateLimit } from "./helpers/rate-limit";
import { removeSelicToday, seedSelicToday } from "./helpers/selic";

// --background dos dois temas (DESIGN.md).
const BACKGROUND = { light: "rgb(255, 255, 255)", dark: "rgb(18, 18, 18)" };

async function setTheme(page: Page, value: "dark" | "light") {
  const { hostname } = new URL(page.url());
  await page
    .context()
    .addCookies([{ name: "theme", value, domain: hostname, path: "/" }]);
  await page.reload();
}

// O arquivo roda antes dos outros (ordem alfabética): devolve a base como estava.
test.afterEach(async ({ page }) => {
  await page.request.put("/api/posicoes", { data: { positions: [] } });
  await removeSelicToday();
});

test("plano: ordens do aporte padrão, recálculo ao digitar e aviso ao trocar o modo (CA16)", async ({
  page,
}) => {
  await signIn(page);
  await seedSelicToday();
  // As posições entram pela rota, com a sessão do navegador.
  const saved = await page.request.put("/api/posicoes", {
    data: {
      positions: [
        { code: "BOVA11", valueCents: 100_000, mapping: "automatic" },
        { code: "LCI Banco X", valueCents: 300_000, mapping: "automatic" },
      ],
    },
  });
  expect(saved.ok()).toBe(true);

  await page.goto("/plano");
  await expect(page).toHaveTitle("Plano · Ankyra");
  const field = page.getByLabel("Quanto você vai aplicar?");
  await expect(field).toHaveValue("5.000,00");
  const orders = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Ordens" }) });
  await expect(orders.getByText(/Comprar · /).first()).toBeVisible();
  await expect(page.getByText("valores de exemplo")).toHaveCount(0);
  const before = await orders.innerText();

  await test.step("digitar outro valor muda as ordens sem clicar em nada", async () => {
    await field.fill("1.000,00");
    await expect(orders).not.toContainText("—");
    await expect(orders.getByText(/Comprar · /).first()).toBeVisible();
    await expect(orders).not.toHaveText(before);
  });

  await test.step("campo vazio pede o valor", async () => {
    await field.fill("");
    await expect(page.getByText("Informe o valor.")).toBeVisible();
    await expect(
      page.getByText("Informe um valor para ver as ordens."),
    ).toBeVisible();
    await field.fill("5.000,00");
    await expect(orders.getByText(/Comprar · /).first()).toBeVisible();
  });

  await test.step("trocar para o modo diferente do da regra mostra o aviso", async () => {
    const contribution = page.getByRole("radio", { name: "Só aportar" });
    const ruleIsContribution = await contribution.isChecked();
    const other = page.getByRole("radio", {
      name: ruleIsContribution ? "Rebalancear tudo" : "Só aportar",
    });
    await other.check();
    await expect(
      page.getByText(
        ruleIsContribution
          ? "Fora do calendário: este é um mês de aporte."
          : "Fora da regra: este mês é de rebalanceamento integral.",
        { exact: false },
      ),
    ).toBeVisible();
    await expect(orders).not.toContainText("—");
  });

  for (const theme of ["light", "dark"] as const) {
    await test.step(`tema ${theme}`, async () => {
      await setTheme(page, theme);
      expect(
        await page.evaluate(
          () => getComputedStyle(document.body).backgroundColor,
        ),
      ).toBe(BACKGROUND[theme]);
      await expect(field).toBeVisible();
      await expect(orders.getByText(/Comprar · /).first()).toBeVisible();
    });
  }
});

test("plano: imposto estimado na venda de ETF, só no rebalanceamento (CA15, RN-15)", async ({
  page,
}) => {
  await clearSignInRateLimit();
  await signIn(page);
  await seedSelicToday();

  await test.step("grava as posições com preço médio e quantidade", async () => {
    await page.goto("/carteira/posicoes");
    const first = page.getByRole("group", { name: "Posição 1" });
    await first.getByLabel("Código").fill("BOVA11");
    const bova = page.getByRole("group", { name: "BOVA11" });
    await bova.getByLabel("Valor", { exact: true }).fill("10.000,00");
    await bova.getByLabel("Preço médio").fill("80,00");
    await bova.getByLabel("Quantidade").fill("100");
    await page.getByRole("button", { name: "Adicionar posição" }).click();
    await page
      .getByRole("group", { name: "Posição 2" })
      .getByLabel("Código")
      .fill("LCI Banco X");
    await page
      .getByRole("group", { name: "LCI Banco X" })
      .getByLabel("Valor", { exact: true })
      .fill("1.000,00");
    await page.getByRole("button", { name: "Salvar posições" }).click();
    await expect(page.getByText("Posições salvas.")).toBeVisible();
  });

  await page.goto("/plano");
  const orders = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Ordens" }) });
  const note = orders.getByText("Estimativa. Confira com o seu preço médio.");

  await test.step("a venda mostra 3% do valor vendido e a nota", async () => {
    await page.getByRole("radio", { name: "Rebalancear tudo" }).check();
    // A linha é o pai do texto do rótulo: sobe até o bloco que tem o número.
    const sale = orders
      .getByText("Vender · Brasil")
      .locator("xpath=ancestor::div[1]");
    await expect(sale).toContainText("BOVA11");
    await expect(sale).toContainText("Imposto estimado: R$ ");
    const cents = (await sale.innerText())
      .match(/R\$\s[\d.]+,\d{2}/g)!
      .map((text) => Number(text.replace(/\D/g, "")));
    // Primeiro o valor da venda, depois o imposto: 20% de ganho × 15%.
    expect(cents).toHaveLength(2);
    expect(cents[1]).toBe(Math.round(cents[0]! * 0.03));
    await expect(note).toHaveCount(1);
  });

  await test.step("no modo aporte não há texto de imposto", async () => {
    await page.getByRole("radio", { name: "Só aportar" }).check();
    await expect(orders).not.toContainText("—");
    await expect(orders.getByText(/Comprar · /).first()).toBeVisible();
    await expect(orders).not.toContainText("Imposto estimado");
    await expect(orders).not.toContainText("isenta");
    await expect(note).toHaveCount(0);
  });
  await clearSignInRateLimit();
});
