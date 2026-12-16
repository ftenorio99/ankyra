import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAnkyraMcpServer, startAnkyraMcp } from "./ankyra-mcp";

const KEY = `ank_${"C".repeat(43)}`;
const BASE = "https://ankyra.example.test";
const CONFIG = { base: BASE, key: KEY };

const json = (body: unknown, status = 200, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });

type FetchImpl = (url: string, init: RequestInit) => Promise<Response>;

/** Liga um cliente MCP ao servidor, com uma API falsa no lugar do `fetch`. */
async function connect(
  impl: FetchImpl = async () => json({}),
  timeoutMs?: number,
) {
  const fetchMock = vi.fn(impl);
  const server = createAnkyraMcpServer({
    config: CONFIG,
    fetch: fetchMock as unknown as typeof fetch,
    ...(timeoutMs !== undefined && { timeoutMs }),
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "teste", version: "1.0.0" });
  await server.connect(serverSide);
  await client.connect(clientSide);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await client.callTool({ name, arguments: args });
    const content = result.content as { type: string; text: string }[];
    return { isError: result.isError === true, text: content[0]?.text ?? "" };
  };
  return { client, call, fetchMock };
}

const TOOLS = [
  "get_today",
  "get_positions",
  "get_evolution",
  "list_month_closes",
  "get_month_close",
  "simulate_plan",
];

afterEach(() => {
  vi.restoreAllMocks();
});

describe("servidor MCP: ferramentas (SPEC-96 CA4 e CA13)", () => {
  it("CA4: lista exatamente as seis ferramentas, todas somente leitura", async () => {
    const { client } = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([...TOOLS].sort());
    for (const tool of tools) {
      expect(tool.annotations?.readOnlyHint).toBe(true);
      expect(tool.annotations?.destructiveHint).toBe(false);
      expect(tool.title).toMatch(/\S/);
      expect(tool.description).toMatch(/\S/);
    }
  });

  it("CA13: a descrição da simulação avisa o que é centavo, que não grava e que não é recomendação", async () => {
    const { client } = await connect();
    const { tools } = await client.listTools();
    const description = tools.find(
      (tool) => tool.name === "simulate_plan",
    )?.description;
    expect(description).toContain("centavos");
    expect(description).toContain("500000 = R$ 5.000,00");
    expect(description).toContain("Nada é gravado");
    expect(description).toContain("corretora");
    expect(description).toContain("não é recomendação de investimento");
    expect(description).toContain("imposto");
    expect(description).toContain("estimativa");
  });

  it("CA4: as instruções e as descrições informam a unidade de cada valor", async () => {
    const { client } = await connect();
    const instructions = client.getInstructions() ?? "";
    expect(instructions).toContain("`Cents` estão em centavos");
    expect(instructions).toContain("base 100");
    expect(instructions).toContain("frações");
    expect(instructions).not.toMatch(/os valores estão em centavos/i);
    const { tools } = await client.listTools();
    const describe = (name: string) =>
      tools.find((tool) => tool.name === name)?.description ?? "";
    expect(describe("get_evolution")).toContain("base 100");
    expect(describe("get_evolution")).toContain("Não são valores em reais");
    expect(describe("get_today")).toContain("`totalCents`, em centavos");
    expect(describe("get_today")).toContain("em fração");
    expect(describe("get_positions")).toContain("`valueCents`, em centavos");
  });
});

describe("servidor MCP: requisição (SPEC-96 CA5)", () => {
  it.each([
    ["get_today", {}, "GET", "/api/hoje"],
    ["get_positions", {}, "GET", "/api/posicoes"],
    ["get_evolution", {}, "GET", "/api/evolucao"],
    ["list_month_closes", {}, "GET", "/api/plano/fechamentos"],
    [
      "get_month_close",
      { competence: "2026-12" },
      "GET",
      "/api/plano/fechamentos/2026-12",
    ],
  ])("%s faz um GET sem corpo", async (name, args, method, route) => {
    const { call, fetchMock } = await connect();
    await call(name, args);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`${BASE}${route}`);
    expect(init.method).toBe(method);
    expect(init.body).toBeUndefined();
    expect(init.redirect).toBe("error");
    expect(init.headers).toMatchObject({ Authorization: `Bearer ${KEY}` });
  });

  it("simulate_plan faz um POST com o corpo da tabela e sem mode quando ele falta", async () => {
    const { call, fetchMock } = await connect();
    await call("simulate_plan", { contributionCents: 500_000 });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`${BASE}/api/plano/simular`);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({
      contributionCents: 500_000,
    });
    expect(init.redirect).toBe("error");
  });

  it("simulate_plan envia o mode informado", async () => {
    const { call, fetchMock } = await connect();
    await call("simulate_plan", {
      contributionCents: 0,
      mode: "rebalance",
    });
    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(init.body as string)).toEqual({
      contributionCents: 0,
      mode: "rebalance",
    });
  });

  it("a chave só vai no cabeçalho Authorization", async () => {
    const { call, fetchMock } = await connect();
    await call("get_month_close", { competence: "2026-12" });
    await call("simulate_plan", { contributionCents: 1 });
    for (const [url, init] of fetchMock.mock.calls) {
      const { headers, ...rest } = init;
      expect(url).not.toContain(KEY);
      expect(JSON.stringify(rest)).not.toContain(KEY);
      expect(JSON.stringify(headers)).toContain(KEY);
      expect(Object.keys(headers as object).sort()).toEqual(
        [
          "Accept",
          ...(init.body === undefined ? [] : ["Content-Type"]),
          "Authorization",
        ].sort(),
      );
    }
  });
});

describe("servidor MCP: resposta de sucesso (SPEC-96 CA6)", () => {
  it.each([
    [
      "get_today",
      {},
      { competence: "2026-12", totalCents: 4_000_000, extra: [1] },
    ],
    ["get_positions", {}, { positions: [] }],
    ["get_evolution", {}, { points: [] }],
    ["list_month_closes", {}, { closes: [] }],
    ["get_month_close", { competence: "2026-12" }, { competence: "2026-12" }],
    [
      "simulate_plan",
      { contributionCents: 500_000 },
      { orders: { CDI: 1 }, nulo: null },
    ],
  ])("%s devolve o JSON da API como veio", async (name, args, body) => {
    const { call } = await connect(async () => json(body));
    const result = await call(name, args);
    expect(result.isError).toBe(false);
    expect(JSON.parse(result.text)).toEqual(body);
  });
});

describe("servidor MCP: argumentos inválidos (SPEC-96 CA7)", () => {
  it.each([
    ["get_month_close", {}],
    ["get_month_close", { competence: "2026-13" }],
    ["get_month_close", { competence: "2026-1" }],
    ["simulate_plan", {}],
    ["simulate_plan", { contributionCents: -1 }],
    ["simulate_plan", { contributionCents: 10.5 }],
    ["simulate_plan", { contributionCents: "500000" }],
    ["simulate_plan", { contributionCents: 100_000_000_000_000 }],
    ["simulate_plan", { contributionCents: 1, mode: "outro" }],
  ])("%s com %j devolve isError sem fazer requisição", async (name, args) => {
    const { call, fetchMock } = await connect();
    const result = await call(name, args);
    expect(result.isError).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
    // CA10: o erro não repete o que o modelo enviou.
    for (const value of Object.values(args)) {
      expect(result.text).not.toContain(String(value));
    }
  });

  it.each([0, 99_999_999_999_999])("aceita o limite %d", async (cents) => {
    const { call, fetchMock } = await connect();
    const result = await call("simulate_plan", { contributionCents: cents });
    expect(result.isError).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("servidor MCP: erros da API (SPEC-96 CA8, CA9 e CA10)", () => {
  const envelope = (codigo: string, extra: object = {}) => ({
    erro: { codigo, mensagem: `mensagem de ${codigo}`, ...extra },
  });

  it("CA8: devolve o código e a mensagem do envelope", async () => {
    const { call } = await connect(async () =>
      json(envelope("nao-encontrado"), 404),
    );
    const result = await call("get_month_close", { competence: "2026-12" });
    expect(result.isError).toBe(true);
    expect(result.text).toContain("nao-encontrado");
    expect(result.text).toContain("mensagem de nao-encontrado");
  });

  it("CA8: no 409 plano-bloqueado devolve também os bloqueios", async () => {
    const { call } = await connect(async () =>
      json(envelope("plano-bloqueado", { bloqueios: ["month-closed"] }), 409),
    );
    const result = await call("simulate_plan", {
      contributionCents: 123_456_789,
    });
    expect(result.isError).toBe(true);
    expect(result.text).toContain("plano-bloqueado");
    expect(result.text).toContain("month-closed");
    expect(result.text).not.toContain("123456789");
  });

  it("CA8: no 401 manda não repetir a chamada", async () => {
    const { call } = await connect(async () =>
      json(envelope("chave-invalida"), 401),
    );
    const result = await call("get_today");
    expect(result.isError).toBe(true);
    expect(result.text).toContain("chave-invalida");
    expect(result.text).toContain("Não repita a chamada");
  });

  it("CA8: aceita código com sublinhado, como o nao_autenticado do proxy", async () => {
    const { call } = await connect(async () =>
      json(envelope("nao_autenticado"), 401),
    );
    const result = await call("get_today");
    expect(result.isError).toBe(true);
    expect(result.text).toContain("nao_autenticado");
    expect(result.text).toContain("Não repita a chamada");
  });

  it("CA8: no 429 manda não repetir e informa o Retry-After", async () => {
    const { call } = await connect(async () =>
      json(envelope("muitas-tentativas"), 429, { "Retry-After": "42" }),
    );
    const result = await call("get_today");
    expect(result.isError).toBe(true);
    expect(result.text).toContain("Não repita a chamada");
    expect(result.text).toContain("42 segundos");
  });

  it("CA8: no 429 sem Retry-After válido não inventa segundos", async () => {
    const options: Record<string, string>[] = [{}, { "Retry-After": "amanha" }];
    for (const headers of options) {
      const { call } = await connect(async () =>
        json(envelope("muitas-tentativas"), 429, headers),
      );
      const result = await call("get_today");
      expect(result.text).toContain("Não repita a chamada");
      expect(result.text).not.toMatch(/\d+ segundos/);
    }
  });

  const PHRASES: [string, FetchImpl][] = [
    ["erro sem o formato do envelope", async () => json({ message: "x" }, 500)],
    [
      "erro que não é JSON",
      async () =>
        new Response("<html>segredo-do-corpo</html>", { status: 502 }),
    ],
    [
      "2xx que não é JSON",
      async () => new Response("segredo-do-corpo", { status: 200 }),
    ],
    [
      "redirecionamento",
      async () => {
        throw new TypeError("redirect segredo-da-excecao");
      },
    ],
    [
      "falha de rede",
      async () => {
        throw new Error(`ECONNREFUSED segredo-da-excecao ${KEY}`);
      },
    ],
  ];

  it.each(PHRASES)(
    "CA9: %s vira uma frase fixa, sem corpo nem exceção",
    async (_label, impl) => {
      const { call } = await connect(impl);
      const result = await call("get_today");
      expect(result.isError).toBe(true);
      expect(result.text).not.toContain("segredo");
      expect(result.text).not.toContain(KEY);
      expect(result.text).toMatch(/Ankyra|chamada/);
    },
  );

  it("CA9: sem resposta no prazo devolve a frase de tempo esgotado e o servidor segue atendendo", async () => {
    let calls = 0;
    const { call } = await connect((_url, init) => {
      calls += 1;
      if (calls > 1) return Promise.resolve(json({ ok: true }));
      return new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () =>
          reject(init.signal?.reason),
        );
      });
    }, 20);
    const slow = await call("get_today");
    expect(slow.isError).toBe(true);
    expect(slow.text).toContain("não respondeu a tempo");
    const next = await call("get_today");
    expect(next.isError).toBe(false);
    expect(JSON.parse(next.text)).toEqual({ ok: true });
  });

  it("CA9: corpo que para no meio devolve a frase de tempo esgotado", async () => {
    const { call } = await connect(async (_url, init) => {
      const stalled = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('{"parcial":'));
          init.signal?.addEventListener("abort", () =>
            controller.error(init.signal?.reason),
          );
        },
      });
      return new Response(stalled, { status: 200 });
    }, 20);
    const result = await call("get_today");
    expect(result.isError).toBe(true);
    expect(result.text).toContain("não respondeu a tempo");
    expect(result.text).not.toContain("parcial");
  });

  it("CA10: a chave não aparece em nenhum resultado, e nada vai para stdout nem stderr", async () => {
    const spies = [
      vi.spyOn(process.stdout, "write").mockReturnValue(true),
      vi.spyOn(process.stderr, "write").mockReturnValue(true),
      ...(["log", "info", "debug", "warn", "error"] as const).map((method) =>
        vi.spyOn(console, method).mockImplementation(() => undefined),
      ),
    ];
    const impls: FetchImpl[] = [
      async () => json({ ok: 1 }),
      async () =>
        json({ erro: { codigo: "chave-invalida", mensagem: KEY } }, 401),
      async () => json(envelope("plano-bloqueado", { bloqueios: [KEY] }), 409),
      async () => new Response(`corpo ${KEY}`, { status: 500 }),
      async () => {
        throw new Error(KEY);
      },
    ];
    const texts: string[] = [];
    for (const impl of impls) {
      const { call } = await connect(impl);
      texts.push((await call("get_today")).text);
      texts.push(
        (await call("simulate_plan", { contributionCents: 777_001 })).text,
      );
      texts.push((await call("get_month_close", { competence: "x" })).text);
    }
    for (const text of texts) {
      expect(text).not.toContain(KEY);
      expect(text).not.toContain("777001");
    }
    // Nenhuma escrita: nem a chave, nem argumentos, nem corpo de resposta.
    for (const spy of spies) expect(spy.mock.calls).toEqual([]);
  });
});

describe("servidor MCP: partida (SPEC-96 CA11)", () => {
  const GOOD = {
    ANKYRA_API_URL: "https://ankyra.example.test",
    ANKYRA_API_KEY: KEY,
  };

  it.each([
    ["sem a URL", { ANKYRA_API_KEY: KEY }, "ANKYRA_API_URL"],
    ["sem a chave", { ANKYRA_API_URL: GOOD.ANKYRA_API_URL }, "ANKYRA_API_KEY"],
    [
      "com URL inválida",
      { ...GOOD, ANKYRA_API_URL: "não é url" },
      "ANKYRA_API_URL",
    ],
    [
      "com http fora de localhost",
      { ...GOOD, ANKYRA_API_URL: "http://ankyra.example.test" },
      "ANKYRA_API_URL",
    ],
  ])(
    "%s sai com 2, stdout vazio e uma linha em stderr",
    (_label, env, name) => {
      const out = vi.spyOn(process.stdout, "write").mockReturnValue(true);
      const lines: string[] = [];
      const result = startAnkyraMcp({
        env,
        fetch: vi.fn() as unknown as typeof fetch,
        stderr: (line) => lines.push(line),
      });
      expect(result).toBe(2);
      expect(out).not.toHaveBeenCalled();
      expect(lines).toHaveLength(1);
      expect(lines[0]).toContain(name);
      expect(lines[0]).not.toContain(KEY);
      expect(lines[0]).not.toContain("não é url");
      expect(lines[0]).not.toContain("\n");
    },
  );
});
