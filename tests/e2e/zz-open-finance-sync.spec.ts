import { createHmac } from "node:crypto";
import { expect, test } from "@playwright/test";
import { E2E_USER, signIn } from "./helpers/auth";
import {
  clearOpenFinanceInvestments,
  seedOpenFinanceInvestments,
  setConnectionLastSyncedAt,
} from "./helpers/open-finance";
import { clearSignInRateLimit } from "./helpers/rate-limit";

const WEBHOOK_SECRET =
  process.env.PLUGGY_WEBHOOK_SECRET ?? "whsec_e2e_test_secret_0123456789";

function signWebhook(rawBody: string, timestampSec: number): string {
  const v1 = createHmac("sha256", WEBHOOK_SECRET)
    .update(`${timestampSec}.${rawBody}`)
    .digest("hex");
  return `t=${timestampSec},v1=${v1}`;
}

test.afterEach(async () => {
  await clearOpenFinanceInvestments(E2E_USER.email);
});

test("rotas de webhook e job funcionam sem sessão e exigem credenciais próprias (CA8–CA12)", async ({
  page,
  request,
}) => {
  // CA8: /carteira exige sessão; webhook e job respondem 401 sem credencial própria.
  await page.goto("/carteira");
  await expect(page).toHaveURL(/\/entrar/);

  const noSigRes = await request.post("/api/open-finance/webhook", {
    data: {
      event: "item/updated",
      eventId: "22222222-2222-4222-8222-222222222222",
      itemId: "11111111-1111-4111-8111-111111111111",
    },
  });
  expect(noSigRes.status()).toBe(401);

  const noJobAuth = await request.post("/api/jobs/open-finance");
  expect([401, 503]).toContain(noJobAuth.status());

  const nowSec = Math.floor(Date.now() / 1000);

  // CA12: timestamp expirado (> 5 min) rejeitado com 401 mesmo com HMAC válido.
  const validBody = JSON.stringify({
    event: "item/updated",
    eventId: "33333333-3333-4333-8333-333333333333",
    itemId: "99999999-9999-4999-8999-999999999999",
  });
  const expiredRes = await request.post("/api/open-finance/webhook", {
    data: validBody,
    headers: {
      "content-type": "application/json",
      "x-pluggy-signature": signWebhook(validBody, nowSec - 301),
    },
  });
  expect(expiredRes.status()).toBe(401);

  // CA10: corpo vazio, JSON inválido, ausência de eventId e itemId malicioso respondem 400.
  for (const badBody of [
    "",
    "{",
    JSON.stringify({
      event: "item/updated",
      itemId: "99999999-9999-4999-8999-999999999999",
    }),
    JSON.stringify({
      event: "item/updated",
      eventId: "44444444-4444-4444-8444-444444444444",
      itemId: "<script>alert(1)</script>",
    }),
  ]) {
    const badRes = await request.post("/api/open-finance/webhook", {
      data: Buffer.from(badBody, "utf8"),
      headers: {
        "content-type": "application/json",
        "x-pluggy-signature": signWebhook(badBody, nowSec),
      },
    });
    expect(badRes.status()).toBe(400);
  }

  // CA9 + CA11: itemId inexistente responde 200 ignorado; reenvio do mesmo eventId com novo timestamp responde duplicate.
  const firstRes = await request.post("/api/open-finance/webhook", {
    data: validBody,
    headers: {
      "content-type": "application/json",
      "x-pluggy-signature": signWebhook(validBody, nowSec),
    },
  });
  expect(firstRes.status()).toBe(200);
  expect(await firstRes.json()).toEqual({ ok: true, action: "ignored" });

  const retryRes = await request.post("/api/open-finance/webhook", {
    data: validBody,
    headers: {
      "content-type": "application/json",
      "x-pluggy-signature": signWebhook(validBody, nowSec + 1),
    },
  });
  expect(retryRes.status()).toBe(200);
  expect(await retryRes.json()).toEqual({ ok: true, action: "duplicate" });
});

test("Carteira exibe data da última sincronização e alerta quando passa de 7 dias (CA7)", async ({
  page,
}) => {
  await clearSignInRateLimit();
  await signIn(page);

  await seedOpenFinanceInvestments(E2E_USER.email, [
    {
      sourceInvestmentId: "fresh-1",
      code: "BOVA11",
      name: "BOVA11",
      type: "ETF",
      subtype: null,
      balanceCents: 100_000,
      mappingStatus: "mapped",
      assetClass: "IBOV",
    },
  ]);

  // Recente (1 dia atrás): sem alerta.
  await setConnectionLastSyncedAt(
    E2E_USER.email,
    new Date(Date.now() - 1 * 24 * 60 * 60 * 1000),
  );
  await page.goto("/carteira");
  await expect(page.getByText(/Última sincronização:/)).toBeVisible();
  await expect(page.getByText(/Sincronização desatualizada/)).toBeHidden();

  // Desatualizada (10 dias atrás): exibe alerta.
  await setConnectionLastSyncedAt(
    E2E_USER.email,
    new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
  );
  await page.reload();
  await expect(
    page.getByText(/Sincronização desatualizada \(há mais de 7 dias\)\./),
  ).toBeVisible();
});
