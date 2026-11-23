import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers/auth";

// --bg dos dois temas (DESIGN.md).
const BACKGROUND = { light: "rgb(255, 255, 255)", dark: "rgb(15, 17, 19)" };
const MONTHS = [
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

/** Hoje em America/Sao_Paulo, como a tela mostra: "22 de nov 2026". */
function todayInSaoPaulo(): string {
  const [year, month, day] = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
  })
    .format(new Date())
    .split("-")
    .map(Number);
  return `${day} de ${MONTHS[month! - 1]} ${year}`;
}

async function setTheme(page: Page, value: "dark" | "light") {
  const { hostname } = new URL(page.url());
  await page
    .context()
    .addCookies([{ name: "theme", value, domain: hostname, path: "/" }]);
  await page.reload();
}

const row = (page: Page, name: string | RegExp) =>
  page.getByRole("group", { name });

test.describe.configure({ mode: "serial" });

test("posições: cadastrar, mapear, recarregar e remover (CA20)", async ({
  page,
}) => {
  await signIn(page);
  await page.goto("/carteira/posicoes");
  await expect(page).toHaveTitle("Posições · Ankyra");
  await expect(page.getByText("Nenhuma posição informada.")).toBeVisible();

  await test.step("cadastra BOVA11 e CDB Banco Y e salva", async () => {
    const first = row(page, "Posição 1");
    await first.getByLabel("Código").fill("BOVA11");
    await row(page, "BOVA11")
      .getByLabel("Valor", { exact: true })
      .fill("1.000,00");
    await page.getByRole("button", { name: "Adicionar posição" }).click();
    await row(page, "Posição 2").getByLabel("Código").fill("CDB Banco Y");
    await row(page, "CDB Banco Y")
      .getByLabel("Valor", { exact: true })
      .fill("500,00");
    await expect(
      row(page, "BOVA11").getByRole("option", { name: "Pela regra: IBOV" }),
    ).toBeAttached();
    await page.getByRole("button", { name: "Salvar posições" }).click();
    await expect(page.getByText("Posições salvas.")).toBeVisible();
  });

  const outside = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Fora da estratégia" }) });

  await test.step("CDB Banco Y aparece em Fora da estratégia; Mapear leva ao campo de classe", async () => {
    await expect(outside).toBeVisible();
    await expect(outside.getByText("Sem classe pela regra")).toBeVisible();
    await outside.getByRole("link", { name: /CDB Banco Y: Mapear/ }).click();
    const select = row(page, "CDB Banco Y").getByLabel("Classe");
    await expect(select).toBeFocused();
    await select.selectOption("CDI");
    await page.getByRole("button", { name: "Salvar posições" }).click();
    await expect(page.getByText("Posições salvas.")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Fora da estratégia" }),
    ).toHaveCount(0);
  });

  await test.step("recarregar mantém valores e classes", async () => {
    await page.reload();
    await expect(page.getByText("R$ 1.500,00")).toBeVisible();
    await expect(
      page.getByText(`2 posições. Última atualização: ${todayInSaoPaulo()}.`),
    ).toBeVisible();
    await expect(
      row(page, "BOVA11").getByLabel("Valor", { exact: true }),
    ).toHaveValue("1.000,00");
    await expect(row(page, "BOVA11").getByLabel("Classe")).toHaveValue("rule");
    await expect(
      row(page, "CDB Banco Y").getByLabel("Valor", { exact: true }),
    ).toHaveValue("500,00");
    await expect(row(page, "CDB Banco Y").getByLabel("Classe")).toHaveValue(
      "CDI",
    );
  });

  await test.step("remove BOVA11 com confirmação", async () => {
    await row(page, "BOVA11").getByRole("button", { name: "Remover" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText(
      "Remover BOVA11? A posição sai da carteira.",
    );
    await dialog.getByRole("button", { name: "Remover" }).click();
    await expect(row(page, "BOVA11")).toHaveCount(0);
    await page.reload();
    await expect(row(page, "BOVA11")).toHaveCount(0);
    await expect(row(page, "CDB Banco Y")).toBeVisible();
  });

  await test.step("/carteira mostra a data de hoje e o link Atualizar posições", async () => {
    await page.goto("/carteira");
    await expect(
      page.getByText(`Última atualização: ${todayInSaoPaulo()}.`),
    ).toBeVisible();
    await page.getByRole("link", { name: /Atualizar posições/ }).click();
    await expect(page).toHaveURL("/carteira/posicoes");
  });
});

test("posições nos temas claro e escuro, com rótulos e foco visível (CA21)", async ({
  page,
}) => {
  await signIn(page);
  await page.goto("/carteira/posicoes");
  for (const theme of ["light", "dark"] as const) {
    await test.step(`tema ${theme}`, async () => {
      await setTheme(page, theme);
      expect(
        await page.evaluate(
          () => getComputedStyle(document.body).backgroundColor,
        ),
      ).toBe(BACKGROUND[theme]);
      const first = page.getByRole("group").first();
      for (const label of ["Código", "Descrição", "Classe", "Preço médio"]) {
        await expect(first.getByLabel(label)).toBeVisible();
      }
      await expect(first.getByLabel("Valor", { exact: true })).toBeVisible();
      const code = first.getByLabel("Código");
      await code.focus();
      const outline = await code.evaluate((element) => {
        const style = getComputedStyle(element);
        return `${style.outlineStyle} ${style.outlineWidth}`;
      });
      expect(outline).toBe("solid 2px");
      for (const width of [360, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        const overflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        );
        expect(overflow, `${theme} em ${width} px`).toBeLessThanOrEqual(0);
      }
    });
  }
});
