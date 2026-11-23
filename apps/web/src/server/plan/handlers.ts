import { NextResponse } from "next/server";
import { simulatePlanSchema } from "../contracts/plan";
import type { PositionsRepository } from "../positions/repository";
import type { SelicSeries } from "@ankyra/core";
import type { PlanPreferenceValues } from "./preferences";
import { buildPlanSimulation } from "./simulation";

/** Dependências do handler do plano, injetadas pela rota e pelos testes. */
export type PlanDeps = {
  /** Usuário da sessão; `null` sem sessão. */
  getUserId: () => Promise<string | null>;
  positions: PositionsRepository;
  readSeries: () => Promise<SelicSeries>;
  readPreferences: (userId: string) => Promise<PlanPreferenceValues>;
  now?: () => Date;
  log?: (line: string) => void;
};

const NO_STORE = { "Cache-Control": "no-store" };

// As mensagens nunca repetem valores do corpo nem das posições.
const ERRORS = {
  "nao-autenticado": [401, "Entre para continuar."],
  "json-invalido": [400, "O corpo da requisição não é um JSON válido."],
  "dados-invalidos": [422, "Há campos inválidos na simulação."],
  "plano-bloqueado": [409, "O plano não pode ser calculado agora."],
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

/** `POST /api/plano/simular`: calcula as ordens do mês, sem gravar nada. */
export async function handleSimulatePlan(
  request: Request,
  deps: PlanDeps,
): Promise<Response> {
  const log = deps.log ?? ((line: string) => console.warn(line));
  try {
    const userId = await deps.getUserId();
    if (userId === null) return errorResponse("nao-autenticado");

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return errorResponse("json-invalido");
    }
    const parsed = simulatePlanSchema.safeParse(body);
    if (!parsed.success) return errorResponse("dados-invalidos");

    const [positions, series, preferences] = await Promise.all([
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
        now: (deps.now ?? (() => new Date()))(),
        contributionCents: parsed.data.contributionCents,
        ...(parsed.data.mode !== undefined && { mode: parsed.data.mode }),
      });
    } catch (error) {
      // O núcleo recusa a soma da carteira e do aporte; a mensagem fica de fora.
      if (error instanceof RangeError) return errorResponse("dados-invalidos");
      throw error;
    }
    if (result.blocked !== undefined) {
      return errorResponse("plano-bloqueado", { bloqueios: result.blocked });
    }
    return NextResponse.json(result.simulation, { headers: NO_STORE });
  } catch (error) {
    // Só a classe do erro: a mensagem do banco pode conter dados da posição.
    const name =
      error instanceof Error ? error.constructor.name || "Error" : typeof error;
    log(`plano banco=indisponivel classe=${name}`);
    return errorResponse("banco-indisponivel");
  }
}
