import type { Competence, RealQuotaClose, SelicSeries } from "@ankyra/core";
import { NextResponse } from "next/server";
import {
  type EvolutionRow,
  IncompleteSeriesError,
  buildEvolution,
  evolutionEnd,
  evolutionStart,
} from "./evolution";

/** Dependências de `GET /api/evolucao`, injetadas pela rota e pelos testes. */
export type EvolutionDeps = {
  /** Usuário da sessão; `null` sem sessão. */
  getUserId: () => Promise<string | null>;
  readReturns: (from: Competence, to: Competence) => Promise<EvolutionRow[]>;
  readSeries: () => Promise<SelicSeries>;
  /** Fechamentos ativos do usuário com competência `≥ from` (RN-17). */
  readCloses: (userId: string, from: Competence) => Promise<RealQuotaClose[]>;
  now?: () => Date;
  log?: (line: string) => void;
};

const NO_STORE = { "Cache-Control": "no-store" };

// As mensagens nunca citam valores nem competências.
const ERRORS = {
  "nao-autenticado": [401, "Entre para continuar."],
  "serie-incompleta": [
    503,
    "Faltam retornos mensais de um mês da evolução. Tente de novo depois da próxima atualização dos dados.",
  ],
  "banco-indisponivel": [503, "O banco de dados não está respondendo."],
} as const;

type ErrorCode = keyof typeof ERRORS;

function errorResponse(code: ErrorCode): Response {
  const [status, mensagem] = ERRORS[code];
  return NextResponse.json(
    { erro: { codigo: code, mensagem } },
    { status, headers: NO_STORE },
  );
}

/** `GET /api/evolucao`: janela, séries em base 100 e cota real. Só lê. */
export async function handleGetEvolution(
  deps: EvolutionDeps,
): Promise<Response> {
  const log = deps.log ?? ((line: string) => console.warn(line));
  try {
    const userId = await deps.getUserId();
    if (userId === null) return errorResponse("nao-autenticado");

    const now = (deps.now ?? (() => new Date()))();
    const [rows, selicSeries, closes] = await Promise.all([
      deps.readReturns(evolutionStart(), evolutionEnd(now)),
      deps.readSeries(),
      deps.readCloses(userId, evolutionStart()),
    ]);
    const view = buildEvolution({ rows, selicSeries, closes, now });
    return NextResponse.json(view, { status: 200, headers: NO_STORE });
  } catch (error) {
    if (error instanceof IncompleteSeriesError) {
      log(`evolucao serie=incompleta competencia=${error.competence}`);
      return errorResponse("serie-incompleta");
    }
    // Só a classe do erro vai para o log: a mensagem pode ter dados.
    const name =
      error instanceof Error ? error.constructor.name || "Error" : typeof error;
    log(`evolucao banco=indisponivel classe=${name}`);
    return errorResponse("banco-indisponivel");
  }
}
