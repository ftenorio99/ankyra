import type { SelicSeries } from "@ankyra/core";
import { NextResponse } from "next/server";
import type { MonthCloseRepository } from "../plan/month-close-repository";
import type { PlanPreferenceValues } from "../plan/preferences";
import { alvoOf } from "../plan/simulation";
import type { PositionsRepository } from "../positions/repository";
import { copomCalendar } from "./copom-calendar";
import { buildToday } from "./today";

/** Dependências de `GET /api/hoje`, injetadas pela rota e pelos testes. */
export type TodayDeps = {
  /** Usuário da sessão; `null` sem sessão. */
  getUserId: () => Promise<string | null>;
  positions: PositionsRepository;
  readSeries: () => Promise<SelicSeries>;
  readPreferences: (userId: string) => Promise<PlanPreferenceValues>;
  monthCloses: MonthCloseRepository;
  now?: () => Date;
  log?: (line: string) => void;
};

const NO_STORE = { "Cache-Control": "no-store" };

// As mensagens nunca repetem valores das posições nem do fechamento.
const ERRORS = {
  "nao-autenticado": [401, "Entre para continuar."],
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

/**
 * Roda o handler e converte qualquer falha em 503. Só a classe do erro vai
 * para o log: a mensagem pode conter dados da posição.
 */
async function guarded(
  deps: TodayDeps,
  run: () => Promise<Response>,
): Promise<Response> {
  const log = deps.log ?? ((line: string) => console.warn(line));
  try {
    return await run();
  } catch (error) {
    const name =
      error instanceof Error ? error.constructor.name || "Error" : typeof error;
    log(`hoje banco=indisponivel classe=${name}`);
    return errorResponse("banco-indisponivel");
  }
}

/** `GET /api/hoje`: os dados da tela Hoje do mês corrente, só leitura. */
export function handleGetToday(deps: TodayDeps): Promise<Response> {
  return guarded(deps, async () => {
    const userId = await deps.getUserId();
    if (userId === null) return errorResponse("nao-autenticado");

    const now = (deps.now ?? (() => new Date()))();
    const [active, positions, series, preferences] = await Promise.all([
      deps.monthCloses.findActive(userId, alvoOf(now)),
      deps.positions.list(userId),
      deps.readSeries(),
      deps.readPreferences(userId),
    ]);
    const view = buildToday({
      positions,
      series,
      preferences,
      now,
      hasActiveClose: active !== null,
      calendar: copomCalendar,
    });
    return NextResponse.json(view, { status: 200, headers: NO_STORE });
  });
}
