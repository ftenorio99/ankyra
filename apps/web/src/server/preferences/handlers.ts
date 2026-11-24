import { NextResponse } from "next/server";
import { METHODOLOGY_VERSION } from "../plan/simulation";
import {
  type PreferencesDto,
  patchPreferencesSchema,
} from "../contracts/preferences";
import type { PreferenceRow, PreferencesRepository } from "./repository";

/** Dependências de `/api/preferencias`, injetadas pela rota e pelos testes. */
export type PreferencesDeps = {
  /** Usuário da sessão; `null` sem sessão. */
  getUserId: () => Promise<string | null>;
  repository: PreferencesRepository;
  now?: () => Date;
  log?: (line: string) => void;
};

const NO_STORE = { "Cache-Control": "no-store" };

// As mensagens nunca repetem valores do corpo nem das preferências.
const ERRORS = {
  "nao-autenticado": [401, "Entre para continuar."],
  "json-invalido": [400, "O corpo da requisição não é um JSON válido."],
  "dados-invalidos": [422, "Há campos inválidos nas preferências."],
  "banco-indisponivel": [503, "O banco de dados não está respondendo."],
} as const;

type ErrorCode = keyof typeof ERRORS;

function errorResponse(
  code: ErrorCode,
  campos?: Array<{ campo: string }>,
): Response {
  const [status, mensagem] = ERRORS[code];
  return NextResponse.json(
    { erro: { codigo: code, mensagem, ...(campos && { campos }) } },
    { status, headers: NO_STORE },
  );
}

function toDto(row: PreferenceRow): PreferencesDto {
  return { ...row, methodologyVersion: METHODOLOGY_VERSION };
}

/**
 * Roda o handler e converte qualquer falha do banco em 503. Só a classe do
 * erro vai para o log: os valores das preferências não entram nele.
 */
async function guarded(
  deps: PreferencesDeps,
  run: () => Promise<Response>,
): Promise<Response> {
  const log = deps.log ?? ((line: string) => console.warn(line));
  try {
    return await run();
  } catch (error) {
    const name =
      error instanceof Error ? error.constructor.name || "Error" : typeof error;
    log(`preferencias banco=indisponivel classe=${name}`);
    return errorResponse("banco-indisponivel");
  }
}

/** `GET /api/preferencias`: as preferências do usuário, com os padrões sem linha. */
export function handleGetPreferences(deps: PreferencesDeps): Promise<Response> {
  return guarded(deps, async () => {
    const userId = await deps.getUserId();
    if (userId === null) return errorResponse("nao-autenticado");
    const row = await deps.repository.read(userId);
    return NextResponse.json(toDto(row), { status: 200, headers: NO_STORE });
  });
}

/**
 * `PATCH /api/preferencias`: atualiza só os campos enviados. O corpo que não
 * é JSON dá 400; campo desconhecido, vazio ou fora da faixa dá 422, com os
 * nomes dos campos e sem os valores.
 */
export function handlePatchPreferences(
  request: Request,
  deps: PreferencesDeps,
): Promise<Response> {
  return guarded(deps, async () => {
    const userId = await deps.getUserId();
    if (userId === null) return errorResponse("nao-autenticado");

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return errorResponse("json-invalido");
    }
    const parsed = patchPreferencesSchema.safeParse(body);
    if (!parsed.success) {
      const campos = parsed.error.issues.flatMap((issue) =>
        issue.code === "unrecognized_keys"
          ? issue.keys.map((key) => ({ campo: key }))
          : [{ campo: String(issue.path[0] ?? "corpo") }],
      );
      return errorResponse("dados-invalidos", campos);
    }

    const row = await deps.repository.update(
      userId,
      parsed.data,
      (deps.now ?? (() => new Date()))(),
    );
    return NextResponse.json(toDto(row), { status: 200, headers: NO_STORE });
  });
}
