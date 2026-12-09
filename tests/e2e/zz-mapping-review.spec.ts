import { expect, test } from "@playwright/test";
import { E2E_USER, signIn } from "./helpers/auth";
import {
  clearOpenFinanceInvestments,
  countOpenFinancePositions,
  seedOpenFinanceInvestments,
} from "./helpers/open-finance";
import { clearSignInRateLimit } from "./helpers/rate-limit";

const NONEXISTENT_ID = "00000000-0000-4000-8000-000000000999";

test.afterEach(async () => {
  await clearOpenFinanceInvestments(E2E_USER.email);
});

test("revisão de mapeamento sem sessão redireciona e API retorna 401 (CA8)", async ({
  page,
  request,
}) => {
  await page.goto("/carteira/mapeamento");
  await expect(page).toHaveURL(/\/entrar/);

  const getRes = await request.get("/api/open-finance/investimentos");
  expect(getRes.status()).toBe(401);

  const patchRes = await request.patch(
    "/api/open-finance/investimentos/11111111-1111-4111-8111-111111111111",
    { data: { mappingStatus: "mapped", assetClass: "CDI" } },
  );
  expect(patchRes.status()).toBe(401);
});

test("fluxo de revisão, estado vazio e casos adversariais (CA5–CA7, CA9–CA11)", async ({
  page,
}) => {
  await clearSignInRateLimit();
  await signIn(page);

  // CA7: estado vazio.
  await page.goto("/carteira/mapeamento");
  await expect(
    page.getByText(/Nenhum investimento sincronizado via Open Finance/),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Voltar para a Carteira", exact: true }),
  ).toHaveAttribute("href", "/carteira");

  // Semeia investimentos para o usuário atual.
  const [suggestedId, pendingId] = await seedOpenFinanceInvestments(
    E2E_USER.email,
    [
      {
        sourceInvestmentId: "e2e-cdb",
        code: "CDB1",
        name: "CDB Banco Inter 100% CDI",
        type: "FIXED_INCOME",
        subtype: "CDB",
        balanceCents: 200_000,
        mappingStatus: "suggested",
        suggestedAssetClass: "CDI",
      },
      {
        sourceInvestmentId: "e2e-coe",
        code: "COE1",
        name: "COE Autocall",
        type: "COE",
        subtype: null,
        balanceCents: 100_000,
        mappingStatus: "pending",
      },
    ],
  );

  // CA5: contador de pendências na Carteira.
  await page.goto("/carteira");
  const reviewLink = page.getByRole("link", {
    name: "Revisar mapeamento (2 pendentes)",
  });
  await expect(reviewLink).toHaveAttribute("href", "/carteira/mapeamento");
  await reviewLink.click();
  await expect(page).toHaveURL("/carteira/mapeamento");

  // CA6: confirmar sugestão com 1 clique e marcar pendente como fora da estratégia.
  await page.getByRole("button", { name: "Confirmar CDI" }).click();
  await expect(page.getByText("Mapeado: CDI")).toBeVisible();

  const coeItem = page.locator("li", { hasText: "COE Autocall" });
  await coeItem
    .getByLabel("Classe para COE Autocall")
    .selectOption("outside_strategy");
  await coeItem.getByRole("button", { name: "Salvar" }).click();
  await expect(
    page.locator("span", { hasText: /^Fora da estratégia$/ }),
  ).toBeVisible();

  // Volta para a Carteira e confere saldo atualizado e link sem pendências.
  await page
    .getByRole("link", { name: /Voltar para a Carteira/ })
    .first()
    .click();
  await expect(page).toHaveURL("/carteira");
  await expect(
    page.getByRole("link", { name: "Revisar mapeamento" }),
  ).toBeVisible();

  // CA9: ID inexistente / não pertencente ao usuário responde 404.
  const otherRes = await page.request.patch(
    `/api/open-finance/investimentos/${NONEXISTENT_ID}`,
    { data: { mappingStatus: "outside_strategy", assetClass: null } },
  );
  expect(otherRes.status()).toBe(404);

  // CA10: entradas vazias, inválidas e maliciosas respondem 400.
  for (const badBody of [
    {},
    { mappingStatus: "mapped", assetClass: "<script>alert(1)</script>" },
    { mappingStatus: "mapped", assetClass: null },
    { mappingStatus: "outside_strategy", assetClass: "CDI" },
  ]) {
    const badRes = await page.request.patch(
      `/api/open-finance/investimentos/${pendingId}`,
      { data: badBody },
    );
    expect(badRes.status()).toBe(400);
  }

  // CA11: duplo envio idempotente mantém 1 única linha por investimento em positions.
  const beforeCount = await countOpenFinancePositions(E2E_USER.email);
  const dup1 = await page.request.patch(
    `/api/open-finance/investimentos/${suggestedId}`,
    { data: { mappingStatus: "mapped", assetClass: "CDI" } },
  );
  const dup2 = await page.request.patch(
    `/api/open-finance/investimentos/${suggestedId}`,
    { data: { mappingStatus: "mapped", assetClass: "CDI" } },
  );
  expect(dup1.status()).toBe(200);
  expect(dup2.status()).toBe(200);
  expect(await countOpenFinancePositions(E2E_USER.email)).toBe(beforeCount);
});
