import { expect, test } from "@playwright/test";
import { E2E_USER, signIn } from "./helpers/auth";
import {
  clearOpenFinanceInvestments,
  clearWebhookEvents,
  seedOpenFinanceInvestments,
  seedWebhookEvents,
} from "./helpers/open-finance";
import { clearSignInRateLimit } from "./helpers/rate-limit";

/**
 * Eventos do webhook com reprocessamento (SPEC-119, CA9/CA12). A Pluggy do e2e
 * aponta para um endereço local que recusa conexão: o reprocessamento roda o
 * processamento de verdade, falha rápido e soma uma tentativa.
 */

const ITEM_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const FAILED_EVENT = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

test.afterEach(async () => {
  await clearWebhookEvents();
  await clearOpenFinanceInvestments(E2E_USER.email);
});

test("sem sessão, /perfil/eventos redireciona e as rotas respondem 401 (CA9/CA12)", async ({
  page,
}) => {
  await page.goto("/perfil/eventos");
  await expect(page).toHaveURL(/\/entrar/);

  const list = await page.request.get("/api/open-finance/eventos");
  expect(list.status()).toBe(401);
  const reprocess = await page.request.post(
    `/api/open-finance/eventos/${FAILED_EVENT}/reprocessar`,
  );
  expect(reprocess.status()).toBe(401);
});

test("Perfil leva aos eventos e Reprocessar soma uma tentativa (CA12)", async ({
  page,
}) => {
  await clearSignInRateLimit();
  await signIn(page);
  await seedOpenFinanceInvestments(E2E_USER.email, [], ITEM_ID);
  await seedWebhookEvents([
    {
      eventId: FAILED_EVENT,
      itemId: ITEM_ID,
      status: "failed",
      lastError: "provider-error",
      receivedAt: new Date(Date.now() - 60 * 60 * 1000),
    },
  ]);

  await page.goto("/perfil");
  await page.getByRole("link", { name: /Eventos do Open Finance/ }).click();
  await expect(page).toHaveURL(/\/perfil\/eventos$/);
  await expect(
    page.getByRole("heading", { name: "Eventos do Open Finance" }),
  ).toBeVisible();
  const row = page.getByRole("listitem").filter({
    hasText: "Atualização da conexão",
  });
  await expect(row).toContainText("Falhou");
  await expect(row).toContainText("1 tentativa");
  await expect(row).toContainText("O Open Finance respondeu com erro.");

  await row.getByRole("button", { name: "Reprocessar" }).click();
  await expect(row).toContainText("2 tentativas");
  await expect(row).toContainText("Não foi possível concluir a sincronização.");

  const api = await page.request.get("/api/open-finance/eventos");
  expect(api.status()).toBe(200);
  expect(api.headers()["cache-control"]).toContain("no-store");
  const text = await api.text();
  expect(text).not.toContain(ITEM_ID);
  expect(JSON.parse(text).events).toEqual([
    expect.objectContaining({
      eventId: FAILED_EVENT,
      status: "failed",
      attempts: 2,
      lastError: "sync-failed",
    }),
  ]);
});
