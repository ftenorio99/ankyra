import { expect, test } from "@playwright/test";
import { E2E_USER, signIn } from "./helpers/auth";
import {
  clearOpenFinanceAccounts,
  seedOpenFinanceLoans,
  setLoansStatus,
} from "./helpers/open-finance";
import { clearSignInRateLimit } from "./helpers/rate-limit";

/**
 * Empréstimos (SPEC-116, CA9/CA12): o estado na lista de conexões da Carteira e
 * o bloco `emprestimos` de `/api/financas`, com empréstimos semeados no banco
 * do e2e e o widget substituído pelo duplo controlado.
 */

const DAY = 24 * 60 * 60 * 1000;
const ITEM_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

/** Data civil `AAAA-MM-DD` em America/Sao_Paulo, deslocada em dias. */
function civilDate(offsetDays: number): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(Date.now() + offsetDays * DAY));
}

test.afterEach(async () => {
  await clearOpenFinanceAccounts(E2E_USER.email);
});

test("GET /api/financas traz o bloco emprestimos e a parcela nas obrigações (CA12)", async ({
  page,
}) => {
  await clearSignInRateLimit();
  await signIn(page);

  const observedAt = new Date(Date.now() - DAY);
  const overdue = civilDate(-3);
  await seedOpenFinanceLoans(
    E2E_USER.email,
    [
      {
        sourceLoanId: "e2e-loan-1",
        productName: "Crédito pessoal",
        outstandingBalanceCents: 1_200_000,
        installmentCents: 80_000,
        nextDueDate: overdue,
        maturityDate: "2030-01-15",
        interestRate: 0.25,
      },
    ],
    observedAt,
  );

  const api = await page.request.get("/api/financas");
  expect(api.status()).toBe(200);
  expect(api.headers()["cache-control"]).toContain("no-store");
  const body = await api.json();
  expect(body.emprestimos).toMatchObject({
    state: "complete",
    notice: null,
    authorizationNeeded: false,
    syncedAt: observedAt.toISOString(),
    totalOutstandingCents: 1_200_000,
    totalInstallmentCents: 80_000,
    incompleteCount: 0,
  });
  expect(body.emprestimos.items).toHaveLength(1);
  expect(body.emprestimos.items[0]).toMatchObject({
    productName: "Crédito pessoal",
    nextDueDate: overdue,
    missing: [],
  });
  expect(JSON.stringify(body)).not.toContain("e2e-loan-1");
  expect(body.obrigacoes).toMatchObject({
    considered: true,
    dueTotalCents: 80_000,
    incomplete: false,
  });
  expect(body.obrigacoes.items).toEqual([
    {
      source: "loan",
      name: "Crédito pessoal",
      amountCents: 80_000,
      dueDate: overdue,
      state: "overdue",
      // SPEC-118: data da origem e frescor do recurso.
      observedAt: observedAt.toISOString(),
      outdated: false,
    },
  ]);

  // Conjunto válido e vazio: "Nenhum empréstimo nas conexões".
  await seedOpenFinanceLoans(E2E_USER.email, [], observedAt);
  const empty = await (await page.request.get("/api/financas")).json();
  expect(empty.emprestimos).toMatchObject({
    state: "none",
    notice: "Nenhum empréstimo nas conexões",
    items: [],
  });
});

test("conexão sem autorização de empréstimos mostra o estado e Reautorizar abre o widget (CA9)", async ({
  page,
}) => {
  await clearSignInRateLimit();
  await signIn(page);
  await seedOpenFinanceLoans(E2E_USER.email, [], new Date(Date.now() - DAY));
  await setLoansStatus(E2E_USER.email, "not_authorized");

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
  await expect(page.getByText(/precisa autorizar empréstimos/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Sincronizar novamente" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Reautorizar" })).toHaveCount(
    1,
  );
  await page.getByRole("button", { name: "Reautorizar" }).click();
  await expect(page.getByTestId("fake-connect")).toBeVisible();
  expect(tokenBodies).toEqual([{ itemId: ITEM_ID }]);

  const api = await (await page.request.get("/api/financas")).json();
  expect(api.emprestimos).toMatchObject({
    state: "unavailable",
    authorizationNeeded: true,
  });

  // Falha: o rótulo muda e o botão some.
  await setLoansStatus(E2E_USER.email, "failed");
  await page.unroute("**/api/open-finance/token");
  await page.reload();
  await expect(
    page.getByText(/empréstimos não atualizados na última tentativa/),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Reautorizar" })).toBeHidden();
});
