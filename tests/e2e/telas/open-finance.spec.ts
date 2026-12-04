import { resolve } from "node:path";
import {
  expect,
  test,
  type Page,
  type Route,
  type TestInfo,
} from "@playwright/test";
import { signIn } from "../helpers/auth";
import { clearSignInRateLimit } from "../helpers/rate-limit";

/**
 * Capturas da tela `conectar-instituicao` (SPEC-82). O widget é o duplo
 * controlado (`NEXT_PUBLIC_FAKE_CONNECT=1`) e as rotas do agregador são
 * respondidas aqui; o estado "conectando" é efêmero e não é capturado.
 */

type Connection = {
  id: string;
  itemId: string;
  connectorName: string | null;
  status: string;
  executionStatus: string | null;
  imported: boolean;
  lastAcquired: boolean;
  lastRejected: number;
};

const ITEM_ID = "11111111-1111-4111-8111-111111111111";

function connection(
  overrides: Partial<Connection> & { id: string },
): Connection {
  return {
    itemId: ITEM_ID,
    connectorName: "Itaú",
    status: "UPDATED",
    executionStatus: "SUCCESS",
    imported: true,
    lastAcquired: true,
    lastRejected: 0,
    ...overrides,
  };
}

/** Grava `screenshots/<tela>--<estado>--<dispositivo>.png`, na raiz do projeto. */
async function shot(
  page: Page,
  testInfo: TestInfo,
  screen: string,
  state: string,
) {
  await page.screenshot({
    path: resolve(
      __dirname,
      `../../../screenshots/${screen}--${state}--${testInfo.project.name}.png`,
    ),
    fullPage: true,
  });
}

/** Responde GET /conexoes com `connections` e POST /conexoes com `created`. */
async function stubOpenFinance(
  page: Page,
  connections: Connection[],
  created = connection({ id: "c1" }),
) {
  await page.route("**/api/open-finance/**", async (route: Route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (pathname.endsWith("/token")) {
      await route.fulfill({ status: 200, json: { connectToken: "token" } });
      return;
    }
    if (request.method() === "GET") {
      await route.fulfill({ status: 200, json: { connections } });
      return;
    }
    const index = connections.findIndex((row) => row.id === created.id);
    if (index === -1) connections.push(created);
    else connections[index] = created;
    await route.fulfill({
      status: 201,
      json: {
        connection: created,
        imported: created.imported,
        acquired: created.imported,
        investments: created.imported ? 2 : 0,
        rejected: 0,
      },
    });
  });
}

test.beforeEach(async ({ page }) => {
  await clearSignInRateLimit();
  await signIn(page);
});

test("conectar-instituicao padrao", async ({ page }, testInfo) => {
  await stubOpenFinance(page, []);
  await page.goto("/carteira");
  await expect(
    page.getByRole("button", { name: "Conectar instituição" }),
  ).toBeVisible();
  await shot(page, testInfo, "conectar-instituicao", "padrao");
});

test("conectar-instituicao lista", async ({ page }, testInfo) => {
  await stubOpenFinance(page, [
    connection({ id: "c1" }),
    connection({
      id: "c2",
      itemId: "22222222-2222-4222-8222-222222222222",
      connectorName: "Banco X",
      status: "WAITING_USER_INPUT",
      executionStatus: null,
      imported: false,
    }),
  ]);
  await page.goto("/carteira");
  await expect(
    page.getByText("Banco X · aguardando autenticação"),
  ).toBeVisible();
  await shot(page, testInfo, "conectar-instituicao", "lista");
});

test("conectar-instituicao sucesso", async ({ page }, testInfo) => {
  await stubOpenFinance(page, []);
  await page.goto("/carteira");
  await page.getByRole("button", { name: "Conectar instituição" }).click();
  await page.getByRole("button", { name: "Simular sucesso" }).click();
  await expect(page.getByText("Instituição conectada.")).toBeVisible();
  await expect(page.getByText("Itaú · dados importados")).toBeVisible();
  await shot(page, testInfo, "conectar-instituicao", "sucesso");
});

test("conectar-instituicao parcial", async ({ page }, testInfo) => {
  await stubOpenFinance(page, [
    connection({
      id: "c1",
      status: "UPDATED",
      executionStatus: "PARTIAL_SUCCESS",
      imported: false,
    }),
  ]);
  await page.goto("/carteira");
  await expect(page.getByText("Itaú · dados parciais")).toBeVisible();
  await shot(page, testInfo, "conectar-instituicao", "parcial");
});

test("conectar-instituicao pendente", async ({ page }, testInfo) => {
  await stubOpenFinance(page, [
    connection({
      id: "c1",
      status: "USER_AUTHORIZATION_PENDING",
      executionStatus: null,
      imported: false,
    }),
  ]);
  await page.goto("/carteira");
  await expect(page.getByText("Itaú · pendente")).toBeVisible();
  await shot(page, testInfo, "conectar-instituicao", "pendente");
});

test("conectar-instituicao erro", async ({ page }, testInfo) => {
  await stubOpenFinance(page, [
    connection({
      id: "c1",
      status: "LOGIN_ERROR",
      executionStatus: "ERROR",
      imported: false,
    }),
  ]);
  await page.goto("/carteira");
  await expect(page.getByText("Itaú · erro de login")).toBeVisible();
  await expect(page.getByRole("button", { name: "Reconectar" })).toBeVisible();
  await shot(page, testInfo, "conectar-instituicao", "erro");
});

test("conectar-instituicao cancelado", async ({ page }, testInfo) => {
  await stubOpenFinance(page, []);
  await page.goto("/carteira");
  await page.getByRole("button", { name: "Conectar instituição" }).click();
  await page.getByRole("button", { name: "Fechar" }).click();
  await expect(page.getByTestId("fake-connect")).toHaveCount(0);
  await shot(page, testInfo, "conectar-instituicao", "cancelado");
});
