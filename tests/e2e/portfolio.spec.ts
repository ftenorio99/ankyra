import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers/auth";

// --bg dos dois temas (DESIGN.md).
const BACKGROUND = { light: "rgb(255, 255, 255)", dark: "rgb(15, 17, 19)" };

async function setTheme(page: Page, value: "dark" | "light") {
  const { hostname } = new URL(page.url());
  await page
    .context()
    .addCookies([{ name: "theme", value, domain: hostname, path: "/" }]);
  await page.reload();
}

const row = (page: Page, name: string | RegExp) =>
  page.getByRole("group", { name });

test("carteira: gravar posições e ver o total e o peso dos blocos (CA13)", async ({
  page,
}) => {
  await signIn(page);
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

  await test.step("limpa as posições para os outros testes", async () => {
    const response = await page.request.put("/api/posicoes", {
      data: { positions: [] },
    });
    expect(response.ok()).toBe(true);
  });
});
