import { NextResponse } from "next/server";
import type { FreshnessRow } from "../../../server/market-data/freshness";

export type HealthDeps = {
  read: () => Promise<FreshnessRow[]>;
  log?: (line: string) => void;
};

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * `GET /api/saude`: confirma que a aplicação e o banco estão de pé e mostra o
 * frescor de cada fonte. O texto do erro gravado nunca sai: só `comErro`.
 * Dado velho ou com erro não muda o status; banco fora do ar dá 503.
 */
export async function handleHealth(deps: HealthDeps): Promise<Response> {
  const log = deps.log ?? ((line: string) => console.warn(line));
  let rows: FreshnessRow[];
  try {
    rows = await deps.read();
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
