import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers/auth";
import { removeSelicToday, seedSelicToday } from "./helpers/selic";

// --bg dos dois temas (DESIGN.md).
const BACKGROUND = { light: "rgb(255, 255, 255)", dark: "rgb(15, 17, 19)" };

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
