import { expect, test, type Page, type Route } from "@playwright/test";
import { signIn } from "./helpers/auth";
import { clearSignInRateLimit } from "./helpers/rate-limit";

/**
 * Fluxo mínimo de Open Finance na Carteira (SPEC-82, CA14/CA15/CA16).
 *
 * As rotas do agregador são respondidas aqui para exercitar a tela sem
 * credenciais da Pluggy. Autorização, validação e persistência reais ficam nos
 * testes unitários; a rota real é conferida sem sessão (CA16), sem mock de
 * autenticação. Um único acesso mantém a suíte longe do limite de entradas.
 *
 * O nome `zz-` mantém este arquivo por último: se ele criasse o usuário antes
 * dos outros, o primeiro acesso dos demais viraria "Entrar" (e não "Criar
 * acesso"), consumindo uma tentativa a mais no limite de 5 por minuto.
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

type Stub = {
  connections: Connection[];
  /** Resposta do próximo POST /conexoes. */
  post: { status: number; body: unknown };
  /** `itemId` recebido em cada POST /token. */
  tokenItemIds: Array<string | undefined>;
  /** Status do GET /conexoes; padrão 200. */
  getStatus?: number;
};

const ITEM_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ITEM_ID = "22222222-2222-4222-8222-222222222222";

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

function success(row: Connection) {
  return {
    status: 201,
    body: {
      connection: row,
      imported: row.imported,
      acquired: row.lastAcquired,
      investments: row.imported ? 2 : 0,
      rejected: row.lastRejected,
    },
  };
}

/** Responde as rotas do agregador a partir do estado do teste. */
async function stubOpenFinance(page: Page, stub: Stub) {
  await page.route("**/api/open-finance/**", async (route: Route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());

    if (pathname.endsWith("/token")) {
      const body = request.postDataJSON() as { itemId?: string } | null;
      stub.tokenItemIds.push(body?.itemId);
      await route.fulfill({
        status: 200,
        json: { connectToken: "token-falso" },
      });
      return;
    }

    if (request.method() === "GET") {
      const status = stub.getStatus ?? 200;
      await route.fulfill({
        status,
        json:
          status === 200
            ? { connections: stub.connections }
            : { erro: { codigo: "aquisicao-falhou", mensagem: "falha" } },
      });
      return;
    }

    const { status, body } = stub.post;
    const created = (body as { connection?: Connection }).connection;
    if (status === 201 && created) {
      const index = stub.connections.findIndex((row) => row.id === created.id);
      if (index === -1) stub.connections.push(created);
      else stub.connections[index] = created;
    }
    await route.fulfill({ status, json: body });
  });
}

const widget = (page: Page) => page.getByTestId("fake-connect");
const listed = (page: Page, text: string) =>
  page.locator("li").filter({ hasText: text });

test("CA14/CA15/CA16: fluxo completo de conexão, estados e sessão real", async ({
  page,
  request,
}) => {
  const stub: Stub = {
    connections: [],
    post: success(connection({ id: "c1" })),
    tokenItemIds: [],
  };
  await stubOpenFinance(page, stub);
  await clearSignInRateLimit();
  await signIn(page);
  await page.goto("/carteira");

  await expect(
    page.getByRole("heading", { name: "Open Finance" }),
  ).toBeVisible();

  await test.step("CA16: as rotas reais exigem sessão (401 sem mock)", async () => {
    expect(
      (await request.post("/api/open-finance/token", { data: {} })).status(),
    ).toBe(401);
    expect(
      (
        await request.post("/api/open-finance/conexoes", {
          data: { itemId: ITEM_ID },
        })
      ).status(),
    ).toBe(401);
    expect((await request.get("/api/open-finance/conexoes")).status()).toBe(
      401,
    );
  });

  await test.step("padrao: sem conexões, só a ação de conectar", async () => {
    await expect(
      page.getByRole("button", { name: "Conectar instituição" }),
    ).toBeVisible();
    await expect(listed(page, "Itaú")).toHaveCount(0);
  });

  await test.step("conectando e cancelado: abre o widget e fecha sem concluir", async () => {
    await page.getByRole("button", { name: "Conectar instituição" }).click();
    await expect(widget(page)).toBeVisible();
    await page.getByRole("button", { name: "Fechar" }).click();
    await expect(widget(page)).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Conectar instituição" }),
    ).toBeVisible();
  });

  await test.step("sucesso: envia o itemId e lista a conexão importada", async () => {
    await page.getByRole("button", { name: "Conectar instituição" }).click();
    await expect(widget(page)).toBeVisible();
    await page.getByRole("button", { name: "Simular sucesso" }).click();
    await expect(page.getByText("Instituição conectada.")).toBeVisible();
    await expect(listed(page, "Itaú · dados importados")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Conectar outra instituição" }),
    ).toBeVisible();
  });

  await test.step("o estado sobrevive ao reload", async () => {
    await page.reload();
    await expect(listed(page, "Itaú · dados importados")).toBeVisible();
  });

  await test.step("pendente: sincronizar novamente mostra aguardando autenticação", async () => {
    stub.post = success(
      connection({
        id: "c1",
        status: "WAITING_USER_INPUT",
        executionStatus: null,
        imported: false,
        lastAcquired: false,
      }),
    );
    await page.getByRole("button", { name: "Sincronizar novamente" }).click();
    await expect(
      page.getByText(
        "Coleta ainda não concluída; o conjunto anterior foi mantido.",
      ),
    ).toBeVisible();
    await expect(listed(page, "Itaú · aguardando autenticação")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Sincronizar novamente" }),
    ).toBeVisible();
  });

  await test.step("CA15: USER_AUTHORIZATION_PENDING fica pendente, nunca importado", async () => {
    stub.connections = [
      connection({
        id: "c1",
        status: "USER_AUTHORIZATION_PENDING",
        executionStatus: null,
        imported: false,
      }),
    ];
    await page.reload();
    await expect(listed(page, "Itaú · pendente")).toBeVisible();
    await expect(page.getByText("dados importados")).toHaveCount(0);
  });

  await test.step("CA15: PARTIAL_SUCCESS aparece como dados parciais", async () => {
    stub.post = success(
      connection({
        id: "c1",
        status: "UPDATED",
        executionStatus: "PARTIAL_SUCCESS",
        imported: false,
        lastAcquired: false,
      }),
    );
    await page.getByRole("button", { name: "Sincronizar novamente" }).click();
    await expect(listed(page, "Itaú · dados parciais")).toBeVisible();
  });

  await test.step("o conjunto válido não esconde erro nem pendência atuais", async () => {
    stub.connections = [
      connection({
        id: "c1",
        status: "LOGIN_ERROR",
        executionStatus: "ERROR",
        imported: true,
      }),
    ];
    await page.reload();
    await expect(
      listed(page, "Itaú · erro de login · dados importados"),
    ).toBeVisible();

    stub.connections = [
      connection({
        id: "c1",
        status: "UPDATED",
        executionStatus: "USER_AUTHORIZATION_PENDING",
        imported: true,
      }),
    ];
    await page.reload();
    await expect(
      listed(page, "Itaú · pendente · dados importados"),
    ).toBeVisible();
  });

  await test.step("rejeições não anunciam sincronização concluída", async () => {
    stub.connections = [
      connection({ id: "c1", imported: true, lastAcquired: true }),
    ];
    stub.post = {
      status: 201,
      body: {
        connection: connection({
          id: "c1",
          imported: true,
          lastAcquired: false,
          lastRejected: 1,
        }),
        imported: true,
        acquired: false,
        investments: 1,
        rejected: 1,
      },
    };
    await page.reload();
    await page.getByRole("button", { name: "Sincronizar novamente" }).click();
    await expect(
      page.getByText(
        "Sincronização incompleta: 1 registro(s) rejeitado(s); o conjunto anterior foi mantido.",
      ),
    ).toBeVisible();
    await expect(page.getByText("Sincronização concluída.")).toHaveCount(0);
  });

  await test.step("CR03: o resultado da tentativa sobrevive ao reload", async () => {
    stub.connections = [
      connection({
        id: "c1",
        imported: true,
        lastAcquired: false,
        lastRejected: 1,
      }),
    ];
    await page.reload();
    await expect(
      listed(
        page,
        "Itaú · dados importados · 1 rejeitado(s) na última tentativa",
      ),
    ).toBeVisible();
    // Sem conjunto válido e sem rejeições, uma tentativa incompleta também é distinta.
    stub.connections = [
      connection({
        id: "c1",
        imported: true,
        lastAcquired: false,
        lastRejected: 0,
      }),
    ];
    await page.reload();
    await expect(
      listed(page, "Itaú · dados importados · última tentativa incompleta"),
    ).toBeVisible();
  });

  await test.step("F01: rejeições visíveis na primeira aquisição (sem conjunto válido)", async () => {
    stub.connections = [
      connection({
        id: "c1",
        imported: false,
        lastAcquired: false,
        lastRejected: 1,
      }),
    ];
    await page.reload();
    await expect(
      listed(page, "Itaú · pendente · 1 rejeitado(s) na última tentativa"),
    ).toBeVisible();
  });

  await test.step("F01: conexão inicial com rejeições usa acquired/rejected", async () => {
    stub.connections = [];
    stub.post = {
      status: 201,
      body: {
        connection: connection({
          id: "c2",
          imported: false,
          lastAcquired: false,
          lastRejected: 1,
        }),
        imported: false,
        acquired: false,
        investments: 0,
        rejected: 1,
      },
    };
    await page.reload();
    await page.getByRole("button", { name: "Conectar instituição" }).click();
    await page.getByRole("button", { name: "Simular sucesso" }).click();
    await expect(
      page.getByText(
        "Instituição conectada, mas 1 registro(s) não puderam ser importados.",
      ),
    ).toBeVisible();
    await expect(page.getByText("Instituição conectada.")).toHaveCount(0);
  });

  await test.step("lista múltiplas conexões", async () => {
    stub.connections = [
      connection({
        id: "c1",
        status: "WAITING_USER_INPUT",
        executionStatus: null,
        imported: false,
      }),
      connection({ id: "c2", itemId: OTHER_ITEM_ID, connectorName: "Banco X" }),
    ];
    await page.reload();
    await expect(listed(page, "Itaú · aguardando autenticação")).toBeVisible();
    await expect(listed(page, "Banco X · dados importados")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Conectar outra instituição" }),
    ).toBeVisible();
  });

  await test.step("erro e reconexão: LOGIN_ERROR pede reconectar e envia o itemId ao token", async () => {
    stub.connections = [
      connection({
        id: "c1",
        status: "LOGIN_ERROR",
        executionStatus: "ERROR",
        imported: false,
      }),
    ];
    await page.reload();
    await expect(listed(page, "Itaú · erro de login")).toBeVisible();
    await page.getByRole("button", { name: "Reconectar" }).click();
    await expect(widget(page)).toBeVisible();
    expect(stub.tokenItemIds.at(-1)).toBe(ITEM_ID);
  });

  await test.step("erro do widget vira alerta sanitizado, sem quebrar a tela (CR06)", async () => {
    await page.getByRole("button", { name: "Simular erro" }).click();
    await expect(
      page.getByText("Não foi possível conectar. Tente novamente."),
    ).toBeVisible();
    // O texto cru do provedor não aparece na interface.
    await expect(page.getByText("erro simulado")).toHaveCount(0);
  });

  await test.step("CR08: falha ao listar conexões não vira ausência de instituições", async () => {
    stub.getStatus = 500;
    await page.reload();
    await expect(
      page.getByText("Não foi possível carregar as conexões."),
    ).toBeVisible();
    stub.getStatus = 200;
  });
});

// Devolve o limite de entradas zero para os arquivos seguintes da suíte.
test.afterEach(async () => {
  await clearSignInRateLimit();
});
