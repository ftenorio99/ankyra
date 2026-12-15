import { NextResponse } from "next/server";
import type { FreshnessRow } from "../../../server/market-data/freshness";

export type HealthDeps = {
  read: () => Promise<FreshnessRow[]>;
  log?: (line: string) => void;
  /** Prazo da leitura do banco, em ms. */
  timeoutMs?: number;
};

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * Prazo da leitura (SPEC-134). Com o banco parado, a conexão pode ficar pendurada em vez de
 * falhar; o healthcheck do Compose (timeout de 5 s) precisa de um 503 antes disso para a
 * troca e a volta do app-deploy enxergarem o banco fora do ar.
 */
export const HEALTH_READ_TIMEOUT_MS = 3_000;

class HealthReadTimeout extends Error {}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new HealthReadTimeout()), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * `GET /api/saude`: confirma que a aplicação e o banco estão de pé e mostra o
 * frescor de cada fonte. O texto do erro gravado nunca sai: só `comErro`.
 * Dado velho ou com erro não muda o status; banco fora do ar, ou sem resposta no prazo, dá 503.
 */
export async function handleHealth(deps: HealthDeps): Promise<Response> {
  const log = deps.log ?? ((line: string) => console.warn(line));
  let rows: FreshnessRow[];
  try {
    rows = await withTimeout(
      deps.read(),
      deps.timeoutMs ?? HEALTH_READ_TIMEOUT_MS,
    );
  } catch (error) {
    const name =
      error instanceof Error ? error.constructor.name || "Error" : typeof error;
    log(`saude banco=indisponivel classe=${name}`);
    return NextResponse.json(
      {
        ok: false,
        erro: {
          codigo: "banco-indisponivel",
          mensagem: "O banco de dados não está respondendo.",
        },
      },
      { status: 503, headers: NO_STORE },
    );
  }
  return NextResponse.json(
    {
      ok: true,
      fontes: rows.map((row) => ({
        fonte: row.source,
        ultimoSucessoEm: row.lastSuccessAt?.toISOString() ?? null,
        ultimaTentativaEm: row.lastAttemptAt?.toISOString() ?? null,
        cobreAte: row.coversUntil,
        comErro: row.error !== null,
      })),
    },
    { headers: NO_STORE },
  );
}
