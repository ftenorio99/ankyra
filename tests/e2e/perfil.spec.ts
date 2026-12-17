import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers/auth";
import { clearSignInRateLimit } from "./helpers/rate-limit";

// --background dos dois temas (DESIGN.md).
const BACKGROUND = { light: "rgb(255, 255, 255)", dark: "rgb(18, 18, 18)" };
const DEFAULTS = {
  theme: "system",
  defaultContributionCents: 500_000,
  minOrderCents: 10_000,
  roundLotCents: 1_000,
  reserveCents: 0,
};

// Devolve as preferências aos padrões: o plano.spec.ts, que roda depois, espera o aporte de R$ 5.000.
test.afterEach(async ({ page }) => {
  await page.request.patch("/api/preferencias", { data: DEFAULTS });
  // Os arquivos seguintes entram sem zerar o limite: a entrada daqui não pode contar para eles.
  await clearSignInRateLimit();
});

test("perfil: tema persiste mesmo sem cookie, valores gravados voltam depois da recarga (CA11)", async ({
  page,
}) => {
  // Os arquivos anteriores já entraram: zera o limite de tentativas antes de entrar.
  await clearSignInRateLimit();
  await signIn(page);
  await page.goto("/perfil");
  await expect(page).toHaveTitle("Perfil · Ankyra");

  await test.step("escolher Escuro grava o tema e a recarga o mantém", async () => {
    // Espera a gravação no banco: o reload sem cookie depende dela.
    const saved = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/preferencias") &&
        response.request().method() === "PATCH",
    );
    await page.getByRole("radio", { name: "Escuro" }).check();
    expect((await saved).ok()).toBe(true);
    await page.reload();
    await expect(page.getByRole("radio", { name: "Escuro" })).toBeChecked();
    expect(
      await page.evaluate(
        () => getComputedStyle(document.body).backgroundColor,
      ),
    ).toBe(BACKGROUND.dark);
  });

  await test.step("sem cookie, o tema vem do banco no primeiro quadro", async () => {
    // Só o cookie do tema: a sessão continua para o afterEach gravar os padrões.
    await page.context().clearCookies({ name: "theme" });
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  });

  await test.step("salvar aporte e limites e relê-los depois da recarga", async () => {
    await fillField(page, "Aporte padrão", "3.000,00");
    await fillField(page, "Ordem mínima", "200,00");
    await fillField(page, "Múltiplo de arredondamento", "5,00");
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText("Preferências salvas.")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel(/Aporte padrão/)).toHaveValue("3.000,00");
    await expect(page.getByLabel(/Ordem mínima/)).toHaveValue("200,00");
    await expect(page.getByLabel(/Múltiplo de arredondamento/)).toHaveValue(
      "5,00",
    );
  });

  await test.step("salvar a reserva, relê-la depois da recarga e recusar negativa (SPEC-114 CA7)", async () => {
    const reserve = page.getByLabel(/Reserva/);
    await expect(reserve).toHaveValue("0,00");
    await expect(
      page.getByText(
        "Valor que fica na conta e não entra no aporte sugerido pelo saldo.",
      ),
    ).toBeVisible();
    await reserve.fill("2.000,00");
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText("Preferências salvas.")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel(/Reserva/)).toHaveValue("2.000,00");

    let patched = false;
    page.on("request", (request) => {
      if (
        request.url().endsWith("/api/preferencias") &&
        request.method() === "PATCH"
      ) {
        patched = true;
      }
    });
    await page.getByLabel(/Reserva/).fill("-10");
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(
      page.getByText(
        "Valor inválido. Use números, com vírgula para os centavos.",
      ),
    ).toBeVisible();
    expect(patched).toBe(false);
  });

  await test.step("a versão da metodologia e o aviso aparecem", async () => {
    await expect(page.getByText("Metodologia v1")).toBeVisible();
    await expect(
      page.getByText("Não é recomendação de investimento.", { exact: false }),
    ).toBeVisible();
  });
});

test("perfil: chave de API criada aparece uma vez, autentica a leitura e a revogação a derruba (SPEC-95 CA15)", async ({
  page,
  playwright,
}) => {
  await clearSignInRateLimit();
  await signIn(page);
  await page.goto("/perfil");
  await expect(page.getByText("Nenhuma chave criada.")).toBeVisible();

  await page.getByLabel("Nome da chave").fill("e2e");
  await page.getByRole("button", { name: "Criar chave" }).click();
  const shown = page.getByText(/^ank_[A-Za-z0-9_-]{43}$/);
  await expect(shown).toBeVisible();
  const key = (await shown.textContent()) ?? "";
  await expect(
    page.getByText("não será mostrada de novo", { exact: false }),
  ).toBeVisible();
  await expect(page.getByText(/e2e \(ank_/)).toBeVisible();

  await test.step("a chave lê dados sem cookie e não escreve", async () => {
    const baseURL = test.info().project.use.baseURL;
    const anonymous = await playwright.request.newContext({ baseURL });
    const headers = { Authorization: `Bearer ${key}` };
    expect((await anonymous.get("/api/hoje", { headers })).status()).toBe(200);
    expect(
      (
        await anonymous.patch("/api/preferencias", {
          headers,
          data: { theme: "dark" },
        })
      ).status(),
    ).toBe(403);
    await anonymous.dispose();
  });

  await test.step("ao recarregar a chave completa some e o uso aparece", async () => {
    await page.reload();
    await expect(page.getByText(key)).toHaveCount(0);
    await expect(page.getByText(/e2e \(ank_/)).toBeVisible();
    await expect(page.getByText(/Último uso/)).toBeVisible();
  });

  await test.step("revogar pede confirmação e a chave deixa de valer", async () => {
    await page.getByRole("button", { name: "Revogar e2e" }).click();
    await page.getByRole("button", { name: "Revogar a chave e2e" }).click();
    await expect(page.getByText("Nenhuma chave criada.")).toBeVisible();
    const anonymous = await playwright.request.newContext({
      baseURL: test.info().project.use.baseURL,
    });
    expect(
      (
        await anonymous.get("/api/hoje", {
          headers: { Authorization: `Bearer ${key}` },
        })
      ).status(),
    ).toBe(401);
    await anonymous.dispose();
  });
});

async function fillField(page: Page, label: string, value: string) {
  await page.getByLabel(new RegExp(label)).fill(value);
}
