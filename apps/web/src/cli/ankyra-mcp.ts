import { resolve } from "node:path";
import { McpServer } from "@modelcontextprotocol/server";
import {
  serveStdio,
  type StdioServerHandle,
} from "@modelcontextprotocol/server/stdio";
import { z } from "zod";
import { competenceSchema } from "../server/contracts/month-close";
import { simulatePlanSchema } from "../server/contracts/plan";
import {
  readApiConfig,
  requestApi,
  type ApiConfig,
  type ApiRequest,
} from "./api-client";

/**
 * Servidor MCP do Ankyra (SPEC-96, ADR 0013): cliente fino sobre a API, por
 * stdio, com a chave de API de leitura. Só tem ferramentas de leitura e a
 * simulação do plano, que não grava. Devolve o JSON da API sem reformular.
 * A chave, os argumentos e o corpo das respostas de erro nunca vão ao stderr
 * nem ao texto dos resultados de erro.
 */

export type AnkyraMcpOptions = {
  config: ApiConfig;
  fetch: typeof fetch;
  /** Tempo máximo de espera por resposta; padrão de 15 segundos. */
  timeoutMs?: number;
};

type ToolResult = {
  content: { type: "text"; text: string }[];
  isError?: true;
};

const MESSAGES = {
  network:
    "Não foi possível falar com a API do Ankyra (rede ou redirecionamento).",
  timeout: "A API do Ankyra não respondeu a tempo.",
  notJson: "A API do Ankyra respondeu com um corpo que não é JSON.",
  unexpected: "A API do Ankyra respondeu com um erro inesperado.",
  internal: "Não foi possível concluir a chamada.",
} as const;

const SIMULATE_DESCRIPTION = [
  "Simula o plano do mês da Carteira Âncora: calcula as ordens de compra e de venda por classe para um aporte informado.",
  "O aporte (`contributionCents`) vai em centavos: 500000 = R$ 5.000,00.",
  "`mode` é opcional: `contribution` (aporte) ou `rebalance` (rebalanceamento); sem ele vale o tipo que a regra indica para o mês.",
  "Nada é gravado nem enviado à corretora, e o resultado não é recomendação de investimento.",
  "O imposto das vendas é uma estimativa.",
  "Com o mês já fechado ou com dados faltando, devolve o erro `plano-bloqueado` e a lista de `bloqueios`.",
].join(" ");

const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  openWorldHint: false,
} as const;

const CONTROL = /[\u0000-\u001f\u007f-\u009f]/g;
const clean = (value: string) => value.replace(CONTROL, "");

// Códigos e bloqueios da API são identificadores curtos; outra coisa não passa.
const IDENTIFIER = /^[a-z][a-z0-9_-]{0,63}$/;

const errorEnvelope = z.object({
  erro: z.object({
    codigo: z.string().regex(IDENTIFIER),
    mensagem: z.string().max(500),
    bloqueios: z.array(z.string().regex(IDENTIFIER)).max(50).optional(),
  }),
});

const failure = (text: string): ToolResult => ({
  content: [{ type: "text", text }],
  isError: true,
});

/** Texto do erro da API no envelope `{ erro }`, sem repetir argumentos. */
function apiErrorText(
  status: number,
  envelope: z.infer<typeof errorEnvelope>["erro"],
  retryAfter: string | null,
): string {
  const lines = [
    `Erro da API do Ankyra (${status}): ${clean(envelope.codigo)}: ${clean(envelope.mensagem)}`,
  ];
  if (envelope.codigo === "plano-bloqueado" && envelope.bloqueios) {
    lines.push(`bloqueios: ${envelope.bloqueios.map(clean).join(", ")}`);
  }
  if (status === 401) {
    lines.push(
      "Não repita a chamada: confira a chave em ANKYRA_API_KEY. Repetir com chave inválida bloqueia o acesso por um tempo.",
    );
  }
  if (status === 429) {
    const seconds =
      retryAfter !== null && /^\d{1,6}$/.test(retryAfter) ? retryAfter : null;
    lines.push(
      seconds === null
        ? "Não repita a chamada agora: o acesso está bloqueado por um tempo."
        : `Não repita a chamada agora: o acesso está bloqueado. Tente de novo em ${seconds} segundos.`,
    );
  }
  return lines.join("\n");
}

/** Faz a chamada e traduz a resposta para o resultado da ferramenta. */
async function callApi(
  options: AnkyraMcpOptions,
  request: Pick<ApiRequest, "method" | "route" | "body">,
): Promise<ToolResult> {
  const outcome = await requestApi(options.config, {
    ...request,
    fetch: options.fetch,
    ...(options.timeoutMs !== undefined && { timeoutMs: options.timeoutMs }),
  });
  if (outcome.kind === "timeout") return failure(MESSAGES.timeout);
  if (outcome.kind === "network") return failure(MESSAGES.network);

  const { response } = outcome;
  let text: string;
  let body: unknown;
  try {
    text = await response.text();
    body = JSON.parse(text);
  } catch (error) {
    // O prazo também vale para o corpo, que pode parar no meio.
    if (error instanceof Error && error.name === "TimeoutError") {
      return failure(MESSAGES.timeout);
    }
    return failure(response.ok ? MESSAGES.notJson : MESSAGES.unexpected);
  }
  if (response.ok) return { content: [{ type: "text", text }] };

  const envelope = errorEnvelope.safeParse(body);
  if (!envelope.success) return failure(MESSAGES.unexpected);
  const message = apiErrorText(
    response.status,
    envelope.data.erro,
    response.headers.get("Retry-After"),
  );
  // Cinto e suspensório: a mensagem vem da rede e nunca pode devolver a chave.
  return failure(message.replaceAll(options.config.key, "[chave]"));
}

/** Cria o servidor com as seis ferramentas; `fetch` entra por parâmetro. */
export function createAnkyraMcpServer(options: AnkyraMcpOptions): McpServer {
  const server = new McpServer(
    { name: "ankyra-mcp", version: "1.0.0" },
    {
      instructions:
        "Consulta e simula a Carteira Âncora do usuário. Só leitura: nada é gravado e nada é enviado à corretora. Unidades: só os campos terminados em `Cents` estão em centavos (500000 = R$ 5.000,00); as séries de `get_evolution` estão em base 100, não em reais; os pesos dos blocos são frações (0.25 = 25%).",
    },
  );

  const run = async (
    request: Pick<ApiRequest, "method" | "route" | "body">,
  ): Promise<ToolResult> => {
    try {
      return await callApi(options, request);
    } catch {
      return failure(MESSAGES.internal);
    }
  };

  const noArguments = z.object({});

  server.registerTool(
    "get_today",
    {
      title: "Mês corrente e patrimônio",
      description:
        "Devolve o mês corrente, o estado do plano, o patrimônio total (`totalCents`, em centavos) e os pesos atual e alvo de cada bloco, em fração (0.25 = 25%).",
      inputSchema: noArguments,
      annotations: READ_ONLY,
    },
    () => run({ method: "GET", route: "/api/hoje" }),
  );
  server.registerTool(
    "get_positions",
    {
      title: "Posições da carteira",
      description:
        "Lista as posições informadas, com classe e valor (`valueCents`, em centavos).",
      inputSchema: noArguments,
      annotations: READ_ONLY,
    },
    () => run({ method: "GET", route: "/api/posicoes" }),
  );
  server.registerTool(
    "get_evolution",
    {
      title: "Evolução da carteira",
      description:
        "Devolve as séries de evolução mensal (teórica, CDI, LCI e real) em base 100: o primeiro ponto vale 100, e 103.2 significa alta de 3,2% desde então. Não são valores em reais.",
      inputSchema: noArguments,
      annotations: READ_ONLY,
    },
    () => run({ method: "GET", route: "/api/evolucao" }),
  );
  server.registerTool(
    "list_month_closes",
    {
      title: "Fechamentos mensais",
      description:
        "Lista os fechamentos de mês, do mais novo para o mais antigo.",
      inputSchema: noArguments,
      annotations: READ_ONLY,
    },
    () => run({ method: "GET", route: "/api/plano/fechamentos" }),
  );
  server.registerTool(
    "get_month_close",
    {
      title: "Fechamento de um mês",
      description:
        "Devolve o fechamento de um mês, com as ordens executáveis, pela competência no formato AAAA-MM.",
      inputSchema: z.object({ competence: competenceSchema }),
      annotations: READ_ONLY,
    },
    ({ competence }) =>
      run({ method: "GET", route: `/api/plano/fechamentos/${competence}` }),
  );
  server.registerTool(
    "simulate_plan",
    {
      title: "Simular o plano do mês",
      description: SIMULATE_DESCRIPTION,
      inputSchema: simulatePlanSchema,
      annotations: READ_ONLY,
    },
    ({ contributionCents, mode }) =>
      run({
        method: "POST",
        route: "/api/plano/simular",
        body: { contributionCents, ...(mode !== undefined && { mode }) },
      }),
  );
  return server;
}

/** Entradas da partida do servidor, injetadas para os testes. */
export type AnkyraMcpStartInput = {
  env: Record<string, string | undefined>;
  fetch: typeof fetch;
  stderr: (line: string) => void;
  timeoutMs?: number;
};

/**
 * Lê a configuração e liga o servidor ao stdio. Com configuração inválida
 * devolve `2` e escreve uma linha no stderr, sem o valor da variável; stdout
 * não recebe nada além de mensagens do protocolo.
 */
export function startAnkyraMcp(
  input: AnkyraMcpStartInput,
): 2 | StdioServerHandle {
  const config = readApiConfig(input.env);
  if ("error" in config) {
    input.stderr(`ankyra-mcp: ${config.error}`);
    return 2;
  }
  return serveStdio(
    () =>
      createAnkyraMcpServer({
        config,
        fetch: input.fetch,
        ...(input.timeoutMs !== undefined && { timeoutMs: input.timeoutMs }),
      }),
    // Só a classe do erro: a mensagem pode trazer dados da chamada.
    { onerror: () => input.stderr("ankyra-mcp: erro no transporte.") },
  );
}

// Só roda como comando (`tsx src/cli/ankyra-mcp.ts`), nunca ao ser importado pelos testes.
if (/ankyra-mcp\.ts$/.test(process.argv[1] ?? "")) {
  try {
    process.loadEnvFile(resolve(__dirname, "../../../../.env"));
  } catch {
    // Sem .env: as variáveis já vêm do ambiente.
  }
  const started = startAnkyraMcp({
    env: process.env,
    fetch: (...args) => fetch(...args),
    stderr: (line) => console.error(line),
  });
  if (started === 2) process.exitCode = 2;
}
