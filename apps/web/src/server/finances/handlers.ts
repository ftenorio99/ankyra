import { NextResponse } from "next/server";
import type { Database } from "../../db/client";
import type { FinancesErrorCode } from "../contracts/finances";
import type { PluggyEnvironment } from "../open-finance/config";
import { loadFinances } from "./service";

/** Dependências de `GET /api/financas`, injetadas pela rota e pelos testes. */
export type FinancesDeps = {
  /** Usuário da sessão; `null` sem sessão. */
  getUserId: () => Promise<string | null>;
  readEnvironment: () => PluggyEnvironment;
  db: Database;
  now?: () => Date;
  log?: (line: string) => void;
};

const NO_STORE = { "Cache-Control": "no-store" };

// As mensagens nunca repetem saldos, contas nem nomes.
const ERRORS: Record<FinancesErrorCode, [number, string]> = {
  "nao-autenticado": [401, "Entre para continuar."],
  "banco-indisponivel": [503, "O banco de dados não está respondendo."],
};

function errorResponse(code: FinancesErrorCode): Response {
  const [status, mensagem] = ERRORS[code];
  return NextResponse.json(
    { erro: { codigo: code, mensagem } },
    { status, headers: NO_STORE },
  );
}

/**
 * `GET /api/financas`: o caixa disponível (RN-26) e, nas próximas specs, os
 * outros blocos. Só lê o banco. Só a classe do erro vai para o log.
 */
export async function handleGetFinances(deps: FinancesDeps): Promise<Response> {
  const log = deps.log ?? ((line: string) => console.warn(line));
  try {
    const userId = await deps.getUserId();
    if (userId === null) return errorResponse("nao-autenticado");
    const now = (deps.now ?? (() => new Date()))();
    const finances = await loadFinances(deps.db, userId, {
      environment: deps.readEnvironment(),
      now,
    });
    return NextResponse.json(finances, { status: 200, headers: NO_STORE });
  } catch (error) {
    const name =
      error instanceof Error ? error.constructor.name || "Error" : typeof error;
    log(`financas banco=indisponivel classe=${name}`);
    return errorResponse("banco-indisponivel");
  }
}
