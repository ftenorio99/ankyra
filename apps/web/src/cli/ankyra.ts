import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import { completionText } from "../app/(app)/today-text";
import { formatBRL, formatCompetence } from "../lib/format";
import type { TodayView } from "../server/contracts/today";

/** Entradas da CLI, injetadas para os testes (como em `runSeedCli`). */
export type AnkyraCliInput = {
  argv: string[];
  env: Record<string, string | undefined>;
  fetch: typeof fetch;
  stdout: (text: string) => void;
  stderr: (line: string) => void;
  /** Tempo máximo de espera por resposta; padrão de 15 segundos. */
  timeoutMs?: number;
};

const USAGE = [
  "uso: npm run --silent ankyra -- <comando> [--json]",
  "",
  "comandos:",
  "  hoje                     o mês corrente e o patrimônio",
  "  posicoes                 as posições da carteira",
  "  evolucao                 o último mês das séries de evolução",
  "  fechamentos [AAAA-MM]    os fechamentos, ou o de um mês",
  "",
  "variáveis: ANKYRA_API_URL e ANKYRA_API_KEY (ambiente ou .env da raiz)",
].join("\n");

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const COMPETENCE = /^\d{4}-(0[1-9]|1[0-2])$/;
const DEFAULT_TIMEOUT_MS = 15_000;

type Command =
  | { route: string; kind: "today" | "positions" | "evolution" | "closes" }
  | { route: string; kind: "close" };

/** Comando e rota da API, ou `null` se os argumentos não formam um comando. */
function parseCommand(positionals: string[]): Command | null {
  const [name, extra, ...rest] = positionals;
  if (rest.length > 0) return null;
  switch (name) {
    case "hoje":
      return extra === undefined ? { kind: "today", route: "/api/hoje" } : null;
    case "posicoes":
      return extra === undefined
        ? { kind: "positions", route: "/api/posicoes" }
        : null;
    case "evolucao":
      return extra === undefined
        ? { kind: "evolution", route: "/api/evolucao" }
        : null;
    case "fechamentos":
      if (extra === undefined) {
        return { kind: "closes", route: "/api/plano/fechamentos" };
      }
      return COMPETENCE.test(extra)
        ? { kind: "close", route: `/api/plano/fechamentos/${extra}` }
        : null;
    default:
      return null;
  }
}

/** Remove caracteres de controle: a resposta vem de fora e vai para o terminal. */
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/g;
const clean = (value: string) => value.replace(CONTROL, "");

const number = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const cents = z.number().int();
const text = z.string().transform(clean);
const completionSchema = z.object({
  key: z.enum([
    "month-closed",
    "blocked",
    "brazil-out",
    "brazil-in",
    "rebalance",
    "contribution",
  ]),
  params: z.record(z.string(), z.unknown()),
});
const todaySchema = z.object({
  competence: z.string().regex(COMPETENCE),
  end: z.string().regex(COMPETENCE),
  completion: completionSchema,
  totalCents: cents,
  selicLastDate: z.string().nullable(),
});
const positionsSchema = z.object({
  positions: z.array(
    z.object({
      code: text,
      assetClass: text.nullable(),
      valueCents: cents,
    }),
  ),
});
const evolutionSchema = z.object({
  points: z.array(
    z.object({
      month: z.string().regex(COMPETENCE),
      theoretical: z.number(),
      cdi: z.number(),
      lci: z.number(),
      real: z.number().nullable(),
    }),
  ),
});
const orderClasses = z.record(z.string(), cents);
const closeSchema = z.object({
  competence: z.string().regex(COMPETENCE),
  planType: z.enum(["contribution", "rebalance"]),
  contributionCents: cents,
  reopenedAt: z.string().nullable(),
  executableOrders: orderClasses,
});
const closesSchema = z.object({ closes: z.array(closeSchema) });

const PLAN_TYPE = { contribution: "aporte", rebalance: "rebalanceamento" };

function closeLine(close: z.infer<typeof closeSchema>): string {
  return [
    formatCompetence(close.competence),
    PLAN_TYPE[close.planType],
    `aporte ${formatBRL(close.contributionCents)}`,
    close.reopenedAt === null ? "reaberto: não" : "reaberto: sim",
  ].join(" · ");
}

/** Texto em português de uma resposta; lança `ZodError` se o formato não é o esperado. */
function render(command: Command, body: unknown): string {
  switch (command.kind) {
    case "today": {
      const view = todaySchema.parse(body);
      return [
        `Competência: ${formatCompetence(view.competence)}`,
        // `params` não tem tipo conferido: a frase pronta também é limpa.
        clean(completionText(view as unknown as TodayView).headline),
        `Patrimônio: ${formatBRL(view.totalCents)}`,
      ].join("\n");
    }
    case "positions": {
      const { positions } = positionsSchema.parse(body);
      if (positions.length === 0) return "Nenhuma posição informada.";
      // O total é o da estratégia (RN-13): só entram as posições com classe.
      const total = positions
        .filter((position) => position.assetClass !== null)
        .reduce((sum, position) => sum + position.valueCents, 0);
      return [
        ...positions.map(
          (position) =>
            `${position.code} · ${position.assetClass ?? "fora da estratégia"} · ${formatBRL(position.valueCents)}`,
        ),
        `Total na estratégia: ${formatBRL(total)}`,
      ].join("\n");
    }
    case "evolution": {
      const { points } = evolutionSchema.parse(body);
      const last = points.at(-1);
      if (last === undefined) return "Sem dados de evolução.";
      return [
        `Mês: ${formatCompetence(last.month)}`,
        `Teórica: ${number.format(last.theoretical)}`,
        `CDI: ${number.format(last.cdi)}`,
        `LCI: ${number.format(last.lci)}`,
        `Real: ${last.real === null ? "sem dado" : number.format(last.real)}`,
      ].join("\n");
    }
    case "closes": {
      const { closes } = closesSchema.parse(body);
      return closes.length === 0
        ? "Nenhum fechamento."
        : closes.map(closeLine).join("\n");
    }
    case "close": {
      const close = closeSchema.parse(body);
      return [
        closeLine(close),
        "Ordens executáveis:",
        ...Object.entries(close.executableOrders).map(
          ([assetClass, value]) =>
            `  ${clean(assetClass)}: ${formatBRL(value)}`,
        ),
      ].join("\n");
    }
  }
}

/** Mensagem curta por status; nunca inclui a chave nem o corpo da resposta. */
function statusMessage(status: number): string {
  switch (status) {
    case 401:
      return "a chave foi recusada (401). Confira ANKYRA_API_KEY.";
    case 403:
      return "a chave não tem permissão para este comando (403).";
    case 404:
      return "não encontrado (404).";
    case 429:
      return "muitas tentativas com chave inválida (429). Espere um minuto.";
    case 503:
      return "o serviço está indisponível (503).";
    default:
      return `resposta inesperada (${status}).`;
  }
}

/** Valida as variáveis; o erro cita só o nome da variável, nunca o valor. */
function readConfig(
  env: AnkyraCliInput["env"],
): { base: string; key: string } | { error: string } {
  const rawUrl = env.ANKYRA_API_URL?.trim();
  const key = env.ANKYRA_API_KEY?.trim();
  if (!rawUrl) return { error: "falta a variável ANKYRA_API_URL." };
  if (!key) return { error: "falta a variável ANKYRA_API_KEY." };
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return { error: "ANKYRA_API_URL não é uma URL válida." };
  }
  const secure =
    url.protocol === "https:" ||
    (url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname));
  if (!secure) {
    return {
      error:
        "ANKYRA_API_URL precisa usar https:// (http:// só vale para localhost).",
    };
  }
  return { base: `${url.origin}${url.pathname.replace(/\/+$/, "")}`, key };
}

/**
 * Comando `npm run --silent ankyra -- <comando>`: faz um `GET` com a chave e
 * mostra a resposta. Sai com 0, 1 (falha da chamada) ou 2 (uso ou configuração).
 * stdout só recebe o resultado; os erros vão para stderr, sem a chave.
 */
export async function runAnkyraCli(input: AnkyraCliInput): Promise<0 | 1 | 2> {
  const usage = (reason: string): 2 => {
    input.stderr(`${reason}\n${USAGE}`);
    return 2;
  };

  let parsed: { values: { json?: boolean }; positionals: string[] };
  try {
    parsed = parseArgs({
      args: input.argv,
      options: { json: { type: "boolean" } },
      allowPositionals: true,
      strict: true,
    });
  } catch {
    return usage("ankyra: opção desconhecida.");
  }
  const command = parseCommand(parsed.positionals);
  if (command === null) return usage("ankyra: comando inválido.");

  const config = readConfig(input.env);
  if ("error" in config) {
    input.stderr(`ankyra: ${config.error}`);
    return 2;
  }

  const fail = (reason: string): 1 => {
    input.stderr(`ankyra: ${reason}`);
    return 1;
  };

  let response: Response;
  try {
    response = await input.fetch(`${config.base}${command.route}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${config.key}`,
        Accept: "application/json",
      },
      // Não segue redirecionamento: a chave não pode ir para outro endereço.
      redirect: "error",
      signal: AbortSignal.timeout(input.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    return fail(
      timedOut
        ? "sem resposta em 15 segundos."
        : "não foi possível falar com o servidor (rede ou redirecionamento).",
    );
  }
  if (!response.ok) return fail(statusMessage(response.status));

  let body: unknown;
  try {
    body = JSON.parse(await response.text());
  } catch {
    return fail("a resposta não é JSON.");
  }

  if (parsed.values.json) {
    input.stdout(`${JSON.stringify(body, null, 2)}\n`);
    return 0;
  }
  try {
    input.stdout(`${render(command, body)}\n`);
    return 0;
  } catch {
    return fail("a resposta não tem o formato esperado.");
  }
}

// Só roda como comando (`tsx src/cli/ankyra.ts`), nunca ao ser importado pelos testes.
if (/ankyra\.ts$/.test(process.argv[1] ?? "")) {
  try {
    process.loadEnvFile(resolve(__dirname, "../../../../.env"));
  } catch {
    // Sem .env: as variáveis já vêm do ambiente.
  }
  void runAnkyraCli({
    argv: process.argv.slice(2),
    env: process.env,
    fetch: (...args) => fetch(...args),
    stdout: (text) => process.stdout.write(text),
    stderr: (line) => console.error(line),
  }).then((code) => {
    process.exitCode = code;
  });
}
