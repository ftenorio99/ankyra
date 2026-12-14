import { NextResponse } from "next/server";
import {
  competenceSchema,
  completeMonthSchema,
} from "../contracts/month-close";
import { simulatePlanSchema } from "../contracts/plan";
import type { PositionsRepository } from "../positions/repository";
import type { SelicSeries } from "@ankyra/core";
import type { PlanPreferenceValues } from "./preferences";
import { buildMonthClose } from "./month-close";
import { monthClosesToCsv } from "./month-close-csv";
import {
  MonthCloseConflictError,
  type MonthCloseRepository,
} from "./month-close-repository";
import { alvoOf, buildPlanSimulation } from "./simulation";

/** Dependências do handler do plano, injetadas pela rota e pelos testes. */
export type PlanDeps = {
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

// As mensagens nunca repetem valores do corpo, das posições nem do fechamento.
const ERRORS = {
  "nao-autenticado": [401, "Entre para continuar."],
  "json-invalido": [400, "O corpo da requisição não é um JSON válido."],
  "dados-invalidos": [422, "Há campos inválidos na simulação."],
  "plano-bloqueado": [409, "O plano não pode ser calculado agora."],
  "competencia-diferente": [409, "A competência não é a do mês corrente."],
  "fechamento-inexistente": [
    404,
    "Não há fechamento ativo para esta competência.",
  ],
  "fechamento-passado": [409, "Só o mês corrente pode ser reaberto."],
  "banco-indisponivel": [503, "O banco de dados não está respondendo."],
} as const;

type ErrorCode = keyof typeof ERRORS;

function errorResponse(code: ErrorCode, extra: object = {}): Response {
  const [status, mensagem] = ERRORS[code];
  return NextResponse.json(
    { erro: { codigo: code, mensagem, ...extra } },
    { status, headers: NO_STORE },
  );
}

function json(body: unknown, status = 200): Response {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

function currentTime(deps: PlanDeps): Date {
  return (deps.now ?? (() => new Date()))();
}

/** Corpo JSON da requisição; `ok: false` quando o texto não é JSON. */
async function readJson(
  request: Request,
): Promise<{ ok: true; body: unknown } | { ok: false }> {
  try {
    return { ok: true, body: await request.json() };
  } catch {
    return { ok: false };
  }
}

/**
 * Roda o handler e converte qualquer falha do banco em 503. Só a classe do
 * erro vai para o log: a mensagem do banco pode conter dados da posição.
 */
async function guarded(
  deps: PlanDeps,
  run: () => Promise<Response>,
): Promise<Response> {
  const log = deps.log ?? ((line: string) => console.warn(line));
  try {
    return await run();
  } catch (error) {
    const name =
      error instanceof Error ? error.constructor.name || "Error" : typeof error;
    log(`plano banco=indisponivel classe=${name}`);
    return errorResponse("banco-indisponivel");
  }
}

/** `POST /api/plano/simular`: calcula as ordens do mês, sem gravar nada. */
export function handleSimulatePlan(
  request: Request,
  deps: PlanDeps,
): Promise<Response> {
  return guarded(deps, async () => {
    const userId = await deps.getUserId();
    if (userId === null) return errorResponse("nao-autenticado");

    const body = await readJson(request);
    if (!body.ok) return errorResponse("json-invalido");
    const parsed = simulatePlanSchema.safeParse(body.body);
    if (!parsed.success) return errorResponse("dados-invalidos");

    const now = currentTime(deps);
    const [active, positions, series, preferences] = await Promise.all([
      deps.monthCloses.findActive(userId, alvoOf(now)),
      deps.positions.list(userId),
      deps.readSeries(),
      deps.readPreferences(userId),
    ]);
    let result;
    try {
      result = buildPlanSimulation({
        positions,
        series,
        preferences,
        now,
        contributionCents: parsed.data.contributionCents,
        ...(parsed.data.mode !== undefined && { mode: parsed.data.mode }),
        existingClose: active !== null,
      });
    } catch (error) {
      // O núcleo recusa a soma da carteira e do aporte; a mensagem fica de fora.
      if (error instanceof RangeError) return errorResponse("dados-invalidos");
      throw error;
    }
    if (result.blocked !== undefined) {
      return errorResponse("plano-bloqueado", { bloqueios: result.blocked });
    }
    return json(result.simulation);
  });
}

/**
 * `POST /api/plano/concluir`: grava o fechamento do mês (RN-24). O servidor
 * recalcula o plano; as ordens do corpo não existem para ele.
 */
export function handleCompleteMonth(
  request: Request,
  deps: PlanDeps,
): Promise<Response> {
  return guarded(deps, async () => {
    const userId = await deps.getUserId();
    if (userId === null) return errorResponse("nao-autenticado");

    const body = await readJson(request);
    if (!body.ok) return errorResponse("json-invalido");
    const parsed = completeMonthSchema.safeParse(body.body);
    if (!parsed.success) return errorResponse("dados-invalidos");
    const { competence, contributionCents, mode } = parsed.data;

    const now = currentTime(deps);
    const alvo = alvoOf(now);
    if (competence !== alvo) return errorResponse("competencia-diferente");

    // Idempotência por competência: o fechamento ativo vale mesmo que o corpo
    // traga outro aporte ou modo, e mesmo que hoje haja bloqueio (SPEC-47).
    const existing = await deps.monthCloses.findActive(userId, alvo);
    if (existing !== null) return json(existing);

    const [positions, series, preferences] = await Promise.all([
      deps.positions.list(userId),
      deps.readSeries(),
      deps.readPreferences(userId),
    ]);
    let build;
    try {
      build = buildMonthClose({
        positions,
        series,
        preferences,
        now,
        contributionCents,
        mode,
      });
    } catch (error) {
      if (error instanceof RangeError) return errorResponse("dados-invalidos");
      throw error;
    }
    if ("blocked" in build) {
      return errorResponse("plano-bloqueado", { bloqueios: build.blocked });
    }

    try {
      return json(await deps.monthCloses.insert(userId, build.values), 201);
    } catch (error) {
      if (!(error instanceof MonthCloseConflictError)) throw error;
      // Dois cliques ou duas abas: a outra gravação venceu. Devolve o mesmo
      // fechamento, sem erro para o usuário (SPEC-47, passo 6).
      const winner = await deps.monthCloses.findActive(userId, alvo);
      if (winner === null) throw error;
      return json(winner);
    }
  });
}

/** `GET /api/plano/fechamentos`: ativos e reabertos, do mais novo. */
export function handleListMonthCloses(deps: PlanDeps): Promise<Response> {
  return guarded(deps, async () => {
    const userId = await deps.getUserId();
    if (userId === null) return errorResponse("nao-autenticado");
    return json({ closes: await deps.monthCloses.list(userId) });
  });
}

/** `GET /api/exportar`: os mesmos fechamentos da lista, em CSV; só lê. */
export function handleExportMonthCloses(deps: PlanDeps): Promise<Response> {
  return guarded(deps, async () => {
    const userId = await deps.getUserId();
    if (userId === null) return errorResponse("nao-autenticado");
    const csv = monthClosesToCsv(await deps.monthCloses.list(userId));
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="fechamentos.csv"',
        ...NO_STORE,
      },
    });
  });
}

/** `GET /api/plano/fechamentos/:competence`: o fechamento ativo, ou 404. */
export function handleGetMonthClose(
  competence: string,
  deps: PlanDeps,
): Promise<Response> {
  return guarded(deps, async () => {
    const userId = await deps.getUserId();
    if (userId === null) return errorResponse("nao-autenticado");
    if (!competenceSchema.safeParse(competence).success) {
      return errorResponse("dados-invalidos");
    }
    const close = await deps.monthCloses.findActive(userId, competence);
    if (close === null) return errorResponse("fechamento-inexistente");
    return json(close);
  });
}

/**
 * `POST /api/plano/fechamentos/:competence/reabrir`: só o mês corrente reabre
 * (SPEC-47). A reabertura é a única alteração permitida num fechamento.
 */
export function handleReopenMonth(
  competence: string,
  deps: PlanDeps,
): Promise<Response> {
  return guarded(deps, async () => {
    const userId = await deps.getUserId();
    if (userId === null) return errorResponse("nao-autenticado");
    if (!competenceSchema.safeParse(competence).success) {
      return errorResponse("dados-invalidos");
    }
    const active = await deps.monthCloses.findActive(userId, competence);
    if (active === null) return errorResponse("fechamento-inexistente");

    const now = currentTime(deps);
    if (competence !== alvoOf(now)) return errorResponse("fechamento-passado");

    const reopened = await deps.monthCloses.reopen(userId, active.id, now);
    if (reopened === null) return errorResponse("fechamento-inexistente");
    return json(reopened);
  });
}
