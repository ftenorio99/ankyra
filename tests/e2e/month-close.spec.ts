import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers/auth";
import { removeMonthCloses } from "./helpers/month-closes";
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

// Devolve a base como estava: sem posições, sem Selic de hoje e sem fechamentos,
// para o `plan.spec.ts` (que roda depois, em ordem alfabética) não ver um mês concluído.
test.afterEach(async ({ page }) => {
  await page.request.put("/api/posicoes", { data: { positions: [] } });
  await removeSelicToday();
  await removeMonthCloses();
});

test("fechamento: conclui o mês, mostra no histórico e reabre (CA19)", async ({
  page,
}) => {
  await signIn(page);
  await seedSelicToday();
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
  await test.step("as três caixas e o botão de concluir", async () => {
    await expect(page.getByText("Antes de concluir")).toBeVisible();
    const concluir = page.getByRole("button", { name: "Concluir o mês" });
    await expect(concluir).toBeDisabled();
    for (const box of await page.getByRole("checkbox").all()) {
      await box.check();
    }
    await expect(concluir).toBeEnabled();
    await concluir.click();
  });

  await test.step("o plano mostra o mês concluído, somente leitura", async () => {
    await expect(page.getByText("Mês concluído.")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Reabrir o mês" }),
    ).toBeVisible();
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    await expect(page.getByLabel("Quanto você vai aplicar?")).toHaveCount(0);
  });

  await test.step("F1: a Hoje mostra Mês concluído.", async () => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { level: 1, name: /^Mês concluído\./ }),
    ).toBeVisible();
    await page.goto("/plano");
  });

  await test.step("o histórico lista o mês", async () => {
    await page.getByRole("link", { name: "Meses concluídos →" }).click();
    await expect(page).toHaveURL(/\/plano\/historico$/);
    const row = page.locator("details").first();
    await row.locator("summary").click();
    await expect(row).toContainText("Mês concluído.");
    await expect(row).not.toContainText("Reaberto em");
  });

  await test.step("reabrir pede confirmação e devolve o simulador", async () => {
    await page.getByRole("link", { name: "← Plano do mês" }).click();
    await page.getByRole("button", { name: "Reabrir o mês" }).click();
    await page.getByRole("button", { name: "Confirmar reabertura" }).click();
    await expect(page.getByLabel("Quanto você vai aplicar?")).toBeVisible();
    await expect(page.getByText("Antes de concluir")).toBeVisible();
  });

  await test.step("no histórico, o mês aparece como reaberto", async () => {
    await page.getByRole("link", { name: "Meses concluídos →" }).click();
    await expect(
      page.getByText(/Reaberto em \d{2}\/\d{2}\/\d{4}/),
    ).toBeVisible();
  });

  for (const theme of ["light", "dark"] as const) {
    await test.step(`tema ${theme}`, async () => {
      await setTheme(page, theme);
      expect(
        await page.evaluate(
          () => getComputedStyle(document.body).backgroundColor,
        ),
      ).toBe(BACKGROUND[theme]);
    });
  }
});
