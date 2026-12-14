import { describe, expect, it, vi } from "vitest";
import { runAnkyraCli } from "./ankyra";

const KEY = `ank_${"B".repeat(43)}`;
const ENV = {
  ANKYRA_API_URL: "https://ankyra.example.test",
  ANKYRA_API_KEY: KEY,
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

async function run(
  argv: string[],
  options: {
    env?: Record<string, string | undefined>;
    response?: Response | ((init: RequestInit) => Promise<Response>);
    timeoutMs?: number;
  } = {},
) {
  const out: string[] = [];
  const err: string[] = [];
  const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
    const response = options.response ?? json({});
    return typeof response === "function" ? response(init) : response;
  });
  const code = await runAnkyraCli({
    argv,
    env: options.env ?? ENV,
    fetch: fetchMock as unknown as typeof fetch,
    stdout: (text) => out.push(text),
    stderr: (line) => err.push(line),
    timeoutMs: options.timeoutMs,
  });
  return { code, out: out.join(""), err: err.join("\n"), fetchMock };
}

const TODAY = {
  competence: "2026-12",
  end: "2026-11",
  completion: { key: "contribution", params: { contributionCents: 500_000 } },
  totalCents: 12_345_678,
  selicLastDate: "2026-12-10",
  blockers: [],
};

const CLOSE = {
  competence: "2026-11",
  planType: "contribution",
  contributionCents: 500_000,
  reopenedAt: null,
  executableOrders: { CDI: 100_000, IMAB5: 0 },
};

describe("CLI ankyra: comandos (SPEC-95 CA17)", () => {
  it.each([
    [["hoje"], "/api/hoje"],
    [["posicoes"], "/api/posicoes"],
    [["evolucao"], "/api/evolucao"],
    [["fechamentos"], "/api/plano/fechamentos"],
    [["fechamentos", "2026-11"], "/api/plano/fechamentos/2026-11"],
  ])(
    "%j faz um único GET a %s com a chave no cabeçalho",
    async (argv, route) => {
      const { fetchMock } = await run(argv, { response: json({}) });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0] as unknown as [
        string,
        RequestInit,
      ];
      expect(url).toBe(`https://ankyra.example.test${route}`);
      expect(init.method).toBe("GET");
      expect(init.redirect).toBe("error");
      expect((init.headers as Record<string, string>).Authorization).toBe(
        `Bearer ${KEY}`,
      );
    },
  );

  it.each([
    [[]],
    [["desconhecido"]],
    [["hoje", "--x"]],
    [["hoje", "sobra"]],
    [["fechamentos", "2026-13"]],
    [["fechamentos", "2026-1"]],
    [["fechamentos", "2026-11", "mais"]],
    [["posicoes", "2026-11"]],
  ])(
    "%j mostra o uso em stderr, sai com 2 e não faz requisição",
    async (argv) => {
      const { code, err, out, fetchMock } = await run(argv);
      expect(code).toBe(2);
      expect(err).toContain("uso:");
      expect(out).toBe("");
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );
});

describe("CLI ankyra: saída em texto (SPEC-95 CA18)", () => {
  it("hoje: competência, frase de conclusão e patrimônio", async () => {
    const { code, out } = await run(["hoje"], { response: json(TODAY) });
    expect(code).toBe(0);
    expect(out).toBe(
      "Competência: dez 2026\nAplicar R$ 5.000. Nenhuma venda.\nPatrimônio: R$ 123.456,78\n",
    );
  });

  it("posicoes: uma linha por posição, classe ou 'fora da estratégia', e o total", async () => {
    const { out } = await run(["posicoes"], {
      response: json({
        positions: [
          { code: "BOVA11", assetClass: "IBOV", valueCents: 100_000 },
          { code: "XPTO", assetClass: null, valueCents: 50_000 },
          { code: "LCI", assetClass: "CDI", valueCents: 250_000 },
        ],
      }),
    });
    expect(out).toBe(
      [
        "BOVA11 · IBOV · R$ 1.000,00",
        "XPTO · fora da estratégia · R$ 500,00",
        "LCI · CDI · R$ 2.500,00",
        "Total na estratégia: R$ 3.500,00",
        "",
      ].join("\n"),
    );
  });

  it("posicoes: lista vazia tem frase própria", async () => {
    const { out } = await run(["posicoes"], {
      response: json({ positions: [] }),
    });
    expect(out).toBe("Nenhuma posição informada.\n");
  });

  it("evolucao: o último mês, com 'sem dado' para a série real nula", async () => {
    const { out } = await run(["evolucao"], {
      response: json({
        points: [
          { month: "2026-10", theoretical: 100, cdi: 100, lci: 100, real: 100 },
          {
            month: "2026-11",
            theoretical: 101.5,
            cdi: 101,
            lci: 100.8,
            real: null,
          },
        ],
      }),
    });
    expect(out).toBe(
      "Mês: nov 2026\nTeórica: 101,50\nCDI: 101,00\nLCI: 100,80\nReal: sem dado\n",
    );
  });

  it("evolucao: com a série real, mostra o valor", async () => {
    const { out } = await run(["evolucao"], {
      response: json({
        points: [
          { month: "2026-11", theoretical: 1, cdi: 1, lci: 1, real: 102.256 },
        ],
      }),
    });
    expect(out).toContain("Real: 102,26");
  });

  it("fechamentos: uma linha por fechamento, e frase própria sem nenhum", async () => {
    const list = await run(["fechamentos"], {
      response: json({
        closes: [
          CLOSE,
          {
            ...CLOSE,
            competence: "2026-10",
            planType: "rebalance",
            reopenedAt: "2026-10-31T00:00:00Z",
          },
        ],
      }),
    });
    expect(list.out).toBe(
      "nov 2026 · aporte · aporte R$ 5.000,00 · reaberto: não\nout 2026 · rebalanceamento · aporte R$ 5.000,00 · reaberto: sim\n",
    );
    const empty = await run(["fechamentos"], {
      response: json({ closes: [] }),
    });
    expect(empty.out).toBe("Nenhum fechamento.\n");
  });

  it("fechamentos AAAA-MM: os dados e as ordens executáveis por classe", async () => {
    const { out } = await run(["fechamentos", "2026-11"], {
      response: json(CLOSE),
    });
    expect(out).toBe(
      "nov 2026 · aporte · aporte R$ 5.000,00 · reaberto: não\nOrdens executáveis:\n  CDI: R$ 1.000,00\n  IMAB5: R$ 0,00\n",
    );
  });

  it("remove caracteres de controle vindos da API", async () => {
    const { out } = await run(["posicoes"], {
      response: json({
        positions: [
          {
            code: "A\u001b[31mB\u0007",
            assetClass: "C\u0000DI",
            valueCents: 1,
          },
        ],
      }),
    });
    expect(out).not.toMatch(/[\u0000-\u0009\u000b-\u001f\u007f]/);
    expect(out).toContain("A[31mB · CDI · R$ 0,01");
  });

  it("remove caracteres de controle também da frase de hoje", async () => {
    const { code, out } = await run(["hoje"], {
      response: json({
        ...TODAY,
        completion: {
          key: "rebalance",
          params: { orderCount: "\u001b[31mX\u0007" },
        },
      }),
    });
    expect(code).toBe(0);
    expect(out).not.toMatch(/[\u0000-\u0009\u000b-\u001f\u007f]/);
    expect(out).toContain("Rebalancear a carteira. [31mX ordens.");
  });
});

describe("CLI ankyra: --json (SPEC-95 CA19)", () => {
  it("stdout recebe só o JSON da resposta", async () => {
    const { code, out, err } = await run(["hoje", "--json"], {
      response: json(TODAY),
    });
    expect(code).toBe(0);
    expect(JSON.parse(out)).toEqual(TODAY);
    expect(err).toBe("");
  });
});

describe("CLI ankyra: configuração (SPEC-95 CA20)", () => {
  it.each([
    ["sem URL", { ANKYRA_API_KEY: KEY }, "ANKYRA_API_URL"],
    ["sem chave", { ANKYRA_API_URL: "https://x.test" }, "ANKYRA_API_KEY"],
    ["URL inválida", { ...ENV, ANKYRA_API_URL: "não é url" }, "ANKYRA_API_URL"],
    [
      "http fora do local",
      { ...ENV, ANKYRA_API_URL: "http://ankyra.test" },
      "ANKYRA_API_URL",
    ],
    [
      "esquema estranho",
      { ...ENV, ANKYRA_API_URL: "ftp://localhost" },
      "ANKYRA_API_URL",
    ],
  ])(
    "%s: sai com 2 e cita o nome da variável, sem o valor",
    async (_label, env, name) => {
      const { code, err, fetchMock } = await run(["hoje"], { env });
      expect(code).toBe(2);
      expect(err).toContain(name);
      expect(err).not.toContain(KEY);
      expect(err).not.toContain("ankyra.test");
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it.each([
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://[::1]:3000",
    "https://ankyra.example.test/",
  ])("aceita %s", async (url) => {
    const { code } = await run(["hoje"], {
      env: { ...ENV, ANKYRA_API_URL: url },
      response: json(TODAY),
    });
    expect(code).toBe(0);
  });
});

describe("CLI ankyra: falhas (SPEC-95 CA21)", () => {
  const expectFailure = (result: Awaited<ReturnType<typeof run>>) => {
    expect(result.code).toBe(1);
    expect(result.out).toBe("");
    expect(result.err.split("\n")).toHaveLength(1);
    expect(result.err).not.toContain(KEY);
  };

  it.each([401, 403, 404, 429, 503, 500])(
    "status %i: uma linha em stderr, stdout vazio, código 1",
    async (status) => {
      expectFailure(
        await run(["hoje"], {
          response: json({ erro: { mensagem: `eco ${KEY}` } }, status),
        }),
      );
    },
  );

  it("resposta que não é JSON", async () => {
    expectFailure(
      await run(["hoje"], {
        response: new Response("<html>", { status: 200 }),
      }),
    );
  });

  it("resposta JSON que não tem o formato esperado", async () => {
    expectFailure(await run(["hoje"], { response: json({ x: 1 }) }));
  });

  it("redirecionamento (o fetch com redirect: error rejeita)", async () => {
    expectFailure(
      await run(["hoje"], {
        response: async () => {
          throw new TypeError(`redirect para outro host com ${KEY}`);
        },
      }),
    );
  });

  it("falha de rede", async () => {
    expectFailure(
      await run(["hoje"], {
        response: async () => {
          throw new Error(`ECONNREFUSED ${KEY}`);
        },
      }),
    );
  });

  it("sem resposta no prazo", async () => {
    expectFailure(
      await run(["hoje"], {
        timeoutMs: 20,
        // Como o fetch real: rejeita quando o sinal de tempo dispara.
        response: (init) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener("abort", () =>
              reject(init.signal?.reason),
            );
          }),
      }),
    );
  });
});
