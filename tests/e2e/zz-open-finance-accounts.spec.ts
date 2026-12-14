import { expect, test } from "@playwright/test";
import { E2E_USER, signIn } from "./helpers/auth";
import {
  clearOpenFinanceAccounts,
  seedOpenFinanceAccounts,
  setAccountsStatus,
  setCreditCardsStatus,
} from "./helpers/open-finance";
import { clearSignInRateLimit } from "./helpers/rate-limit";

/**
 * Caixa disponível na Carteira (SPEC-113, CA12/CA14/CA15), com contas semeadas
 * no banco do e2e e o widget substituído pelo duplo controlado.
 */

const DAY = 24 * 60 * 60 * 1000;
const ITEM_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

/** "DD/MM" em America/Sao_Paulo, como a tela mostra no ano corrente. */
function dayMonth(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
  const [year, month, day] = parts.split("-");
  const currentYear = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
  }).format(new Date());
  return year === currentYear ? `${day}/${month}` : `${day}/${month}/${year}`;
}

// Vencimento da fatura do cartão: daqui a 10 dias, em São Paulo.
const CARD_DUE = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
}).format(new Date(Date.now() + 10 * DAY));

async function seedTwoChecking(observedAt: Date) {
  await seedOpenFinanceAccounts(
    E2E_USER.email,
    [
      { sourceAccountId: "e2e-a", balanceCents: 150_000 },
      { sourceAccountId: "e2e-b", balanceCents: -20_000 },
      // Poupança e cartão ficam fora do caixa (RN-26).
      {
        sourceAccountId: "e2e-s",
        subtype: "SAVINGS_ACCOUNT",
        balanceCents: 900_000,
      },
      {
        sourceAccountId: "e2e-c",
        kind: "credit_card",
        subtype: "CREDIT_CARD",
        // Limite usado (50.000) maior que a fatura a vencer (30.000).
        balanceCents: 50_000,
        availableBalanceCents: null,
        billTotalCents: 30_000,
        billDueDate: CARD_DUE,
      },
    ],
    observedAt,
  );
}

test.afterEach(async () => {
  await clearOpenFinanceAccounts(E2E_USER.email);
});

test("GET /api/financas sem sessão responde 401 (CA12)", async ({
  request,
}) => {
  const response = await request.get("/api/financas");
  expect(response.status()).toBe(401);
});

test("Carteira mostra o caixa disponível, o aviso de antigo e a frase sem contas (CA12/CA14)", async ({
  page,
}) => {
  await clearSignInRateLimit();
  await signIn(page);

  // Sem conexão: a linha não aparece.
  await page.goto("/carteira");
  await expect(page.getByText(/Caixa disponível/)).toBeHidden();

  // Duas contas correntes (R$ 1.500,00 e −R$ 200,00) de 1 dia atrás.
  const recent = new Date(Date.now() - DAY);
  await seedTwoChecking(recent);
  await page.goto("/carteira");
  await expect(
    page.getByText(
      `Caixa disponível: R$ 1.300,00 · sincronizado em ${dayMonth(recent)}.`,
      { exact: true },
    ),
  ).toBeVisible();

  const api = await page.request.get("/api/financas");
  expect(api.status()).toBe(200);
  expect(api.headers()["cache-control"]).toContain("no-store");
  const body = await api.json();
  expect(body.caixa).toEqual({
    totalCents: 130_000,
    syncedAt: recent.toISOString(),
    stale: false,
    accounts: 2,
  });
  // SPEC-115: o cartão semeado aparece no bloco `cartoes`; sem
  // `credit_cards_synced_at`, as obrigações não são consideradas.
  expect(body.cartoes.items).toHaveLength(1);
  expect(body.cartoes.items[0]).toMatchObject({
    usedLimitCents: 50_000,
    billCents: 30_000,
    dueDate: CARD_DUE,
    state: "upcoming",
  });
  expect(body.obrigacoes).toEqual({
    considered: false,
    dueTotalCents: null,
    incomplete: false,
    outdated: false,
    items: [
      {
        source: "credit_card",
        name: "Conta corrente",
        amountCents: 30_000,
        dueDate: CARD_DUE,
        state: "upcoming",
        // SPEC-118: data da origem e frescor do recurso.
        observedAt: recent.toISOString(),
        outdated: false,
      },
    ],
  });

  // 10 dias atrás: aviso de saldo antigo.
  const old = new Date(Date.now() - 10 * DAY);
  await seedTwoChecking(old);
  await page.reload();
  await expect(
    page.getByText(
      `Caixa disponível: R$ 1.300,00 · sincronizado em ${dayMonth(old)}. Saldo antigo (há mais de 7 dias).`,
    ),
  ).toBeVisible();

  // Conexão sem conta de depósito.
  await seedOpenFinanceAccounts(E2E_USER.email, [], recent);
  await page.reload();
  await expect(
    page.getByText("Caixa disponível: nenhuma conta de depósito sincronizada."),
  ).toBeVisible();
});

test("conexão sem autorização de contas mostra o estado e Reautorizar abre o widget (CA15)", async ({
  page,
}) => {
  await clearSignInRateLimit();
  await signIn(page);
  await seedTwoChecking(new Date(Date.now() - DAY));
  await setAccountsStatus(E2E_USER.email, "not_authorized");

  // O token é respondido aqui: a rota real falaria com a Pluggy.
  const tokenBodies: unknown[] = [];
  await page.route("**/api/open-finance/token", async (route) => {
    tokenBodies.push(route.request().postDataJSON());
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ connectToken: "token-e2e" }),
    });
  });

  await page.goto("/carteira");
  await expect(page.getByText(/precisa autorizar contas/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Sincronizar novamente" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Reautorizar" }).click();
  await expect(page.getByTestId("fake-connect")).toBeVisible();
  expect(tokenBodies).toEqual([{ itemId: ITEM_ID }]);

  // Falha: o rótulo muda e o botão some.
  await setAccountsStatus(E2E_USER.email, "failed");
  await page.unroute("**/api/open-finance/token");
  await page.reload();
  await expect(
    page.getByText(/contas não atualizadas na última tentativa/),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Reautorizar" })).toBeHidden();

  // SPEC-115 CA14: cartões sem autorização juntam o estado e trazem um só
  // Reautorizar.
  await setAccountsStatus(E2E_USER.email, "not_authorized");
  await setCreditCardsStatus(E2E_USER.email, "not_authorized");
  await page.reload();
  await expect(
    page.getByText(/precisa autorizar contas · precisa autorizar cartões/),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Reautorizar" })).toHaveCount(
    1,
  );
});
