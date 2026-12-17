import { expect, test, type Page } from "@playwright/test";
import { E2E_USER, signIn } from "./helpers/auth";
import {
  clearOpenFinanceInvestments,
  seedOpenFinancePosition,
} from "./helpers/open-finance";
import { clearSignInRateLimit } from "./helpers/rate-limit";

// --background dos dois temas (DESIGN.md).
const BACKGROUND = { light: "rgb(255, 255, 255)", dark: "rgb(18, 18, 18)" };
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
      for (const label of [
        "Código",
        "Descrição",
        "Classe",
        "Preço médio",
        "Quantidade",
      ]) {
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

const INVALID_QUANTITY =
  "Quantidade inválida. Use um número inteiro maior que zero.";

type SavedPosition = { code: string; quantity: number | null };

async function savedPositions(page: Page): Promise<SavedPosition[]> {
  const response = await page.request.get("/api/posicoes");
  expect(response.ok()).toBe(true);
  return ((await response.json()) as { positions: SavedPosition[] }).positions;
}

test.describe("quantidade nas posições", () => {
  // Cada caso parte de uma única posição sem quantidade.
  test.beforeEach(async ({ page }) => {
    await clearSignInRateLimit();
    await signIn(page);
    const response = await page.request.put("/api/posicoes", {
      data: {
        positions: [
          { code: "BOVA11", valueCents: 1_000_000, mapping: "automatic" },
        ],
      },
    });
    expect(response.ok()).toBe(true);
    await page.goto("/carteira/posicoes");
  });

  test.afterEach(async ({ page }) => {
    await page.request.put("/api/posicoes", { data: { positions: [] } });
    await clearSignInRateLimit();
  });

  const quantity = (page: Page) => row(page, "BOVA11").getByLabel("Quantidade");
  const save = (page: Page) =>
    page.getByRole("button", { name: "Salvar posições" });

  test("entrada inválida e texto malicioso não gravam nem rodam script (CA16)", async ({
    page,
  }) => {
    const dialogs: string[] = [];
    page.on("dialog", (dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });
    for (const text of ["<script>alert(1)</script>", "0", "1,5"]) {
      await test.step(`quantidade ${text}`, async () => {
        await page.reload();
        await quantity(page).fill(text);
        await save(page).click();
        await expect(
          row(page, "BOVA11").getByText(INVALID_QUANTITY),
        ).toBeVisible();
        await page.reload();
        await expect(quantity(page)).toHaveValue("");
      });
    }
    expect(dialogs).toEqual([]);
    expect((await savedPositions(page))[0]?.quantity).toBeNull();
  });

  test("o limite da faixa é gravado e um acima dele é recusado (CA17)", async ({
    page,
  }) => {
    await quantity(page).fill("1.000.000.000.000");
    await save(page).click();
    await expect(page.getByText("Posições salvas.")).toBeVisible();
    await page.reload();
    await expect(quantity(page)).toHaveValue("1.000.000.000.000");

    await quantity(page).fill("1.000.000.000.001");
    await save(page).click();
    await expect(row(page, "BOVA11").getByText(INVALID_QUANTITY)).toBeVisible();
    await page.reload();
    await expect(quantity(page)).toHaveValue("1.000.000.000.000");
  });

  test("sem sessão, gravar posições e simular o plano respondem 401 (CA18)", async ({
    page,
    request,
  }) => {
    const before = await savedPositions(page);
    // `request` é um contexto próprio, sem os cookies da página.
    const put = await request.put("/api/posicoes", {
      data: {
        positions: [
          {
            code: "BOVA11",
            valueCents: 1,
            quantity: 5,
            mapping: "automatic",
          },
        ],
      },
    });
    expect(put.status()).toBe(401);
    const simulation = await request.post("/api/plano/simular", {
      data: { contributionCents: 0, mode: "rebalance" },
    });
    expect(simulation.status()).toBe(401);
    expect(await savedPositions(page)).toEqual(before);
  });

  test("duplo envio grava uma vez (CA19)", async ({ page }) => {
    const puts: string[] = [];
    page.on("request", (sent) => {
      if (sent.method() === "PUT") puts.push(sent.url());
    });
    await quantity(page).fill("100");
    await save(page).dblclick();
    await expect(page.getByText("Posições salvas.")).toBeVisible();
    await page.reload();
    await expect(quantity(page)).toHaveValue("100");
    await expect(page.getByRole("group")).toHaveCount(1);
    expect(puts).toHaveLength(1);
    expect(await savedPositions(page)).toMatchObject([
      { code: "BOVA11", quantity: 100 },
    ]);
  });
});

test.describe("procedência Open Finance e complemento de preço médio (SPEC-86 CA7–CA9)", () => {
  test.beforeEach(async () => {
    await clearSignInRateLimit();
    await clearOpenFinanceInvestments(E2E_USER.email);
  });

  test.afterEach(async () => {
    await clearOpenFinanceInvestments(E2E_USER.email);
  });

  test("exibe procedência, complementa preço médio, rejeita entrada maliciosa e responde 404 em PATCH de id alheio", async ({
    page,
  }) => {
    // CA9: /carteira/posicoes sem sessão redireciona para /entrar.
    await page.goto("/carteira/posicoes");
    await expect(page).toHaveURL(/\/entrar/);

    await signIn(page);
    await seedOpenFinancePosition(E2E_USER.email, {
      code: "BOVA11",
      description: "iShares Ibovespa",
      assetClass: "IBOV",
      valueCents: 150_000,
      quantity: 12,
      quantitySource: "institution",
      averagePriceCents: null,
      averagePriceSource: null,
    });

    await page.goto("/carteira/posicoes");
    const bovaRow = row(page, "BOVA11");
    await expect(bovaRow.getByText("Origem: Open Finance")).toBeVisible();
    await expect(bovaRow.getByText("Da instituição")).toBeVisible();
    await expect(
      bovaRow.getByText(
        "Sem preço médio na instituição — informe para estimar imposto",
      ),
    ).toBeVisible();

    // CA9: entrada maliciosa em Preço médio é rejeitada sem gravar.
    await bovaRow.getByLabel("Preço médio").fill("<script>alert(1)</script>");
    await page.getByRole("button", { name: "Salvar posições" }).click();
    await expect(
      bovaRow.getByText("Preço médio inválido. Use números maiores que zero."),
    ).toBeVisible();

    // CA8: complementa Preço médio e salva; mantém origin=open_finance e quantitySource=institution.
    await bovaRow.getByLabel("Preço médio").fill("110,00");
    await page.getByRole("button", { name: "Salvar posições" }).click();
    await expect(page.getByText("Posições salvas.")).toBeVisible();

    await page.reload();
    await expect(bovaRow.getByLabel("Preço médio")).toHaveValue("110,00");
    await expect(bovaRow.getByText("Informado por você")).toBeVisible();
    await expect(bovaRow.getByText("Da instituição")).toBeVisible();

    const persisted = await page.evaluate(async () => {
      const r = await fetch("/api/posicoes");
      return (await r.json()) as {
        positions: Array<{
          code: string;
          origin: string;
          quantity: number | null;
          quantitySource: string | null;
          averagePriceCents: number | null;
          averagePriceSource: string | null;
        }>;
      };
    });
    expect(persisted.positions.find((p) => p.code === "BOVA11")).toMatchObject({
      origin: "open_finance",
      quantity: 12,
      quantitySource: "institution",
      averagePriceCents: 11_000,
      averagePriceSource: "manual",
    });

    // CA9: PATCH em id inexistente / não pertencente ao usuário responde 404.
    const patchOther = await page.request.patch(
      "/api/posicoes/00000000-0000-4000-8000-000000000999",
      {
        data: { averagePriceCents: 10_000 },
      },
    );
    expect(patchOther.status()).toBe(404);
  });
});
