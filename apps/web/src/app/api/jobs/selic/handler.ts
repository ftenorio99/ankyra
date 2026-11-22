import { NextResponse } from "next/server";
import type { SgsFetchOptions } from "@ankyra/market-data";
import type { Database } from "../../../../db/client";
import {
  isAuthorizedJobRequest,
  readJobsSecret,
} from "../../../../server/jobs/auth";
import { runSelicJob } from "../../../../server/market-data/selic-job";
import type { loadSelicTarget } from "../../../../server/market-data/selic-target";

export type SelicJobDeps = {
  env: Record<string, string | undefined>;
  /** Só é chamado depois da autorização: sem segredo ou sem acesso, nada toca o banco. */
  db: () => Database;
  now: () => Date;
  load?: typeof loadSelicTarget;
  log?: (line: string) => void;
} & SgsFetchOptions;

function error(status: number, codigo: string, mensagem: string) {
  return NextResponse.json({ erro: { codigo, mensagem } }, { status });
}

/**
 * `POST /api/jobs/selic`: confere o segredo, autoriza pelo cabeçalho
 * `Authorization: Bearer <JOBS_SECRET>` e roda o job. Nem o segredo nem o
 * cabeçalho recebido aparecem em resposta ou log.
 */
export async function handleSelicJob(
  request: Request,
  deps: SelicJobDeps,
): Promise<Response> {
  const secret = readJobsSecret(deps.env);
  if (secret === null) {
    return error(
      503,
      "jobs-nao-configurados",
      "Os jobs não estão configurados neste servidor.",
    );
  }
  if (!isAuthorizedJobRequest(request.headers.get("authorization"), secret)) {
    return error(401, "nao-autorizado", "Acesso negado.");
  }

  const result = await runSelicJob({
    db: deps.db(),
    now: deps.now(),
    load: deps.load,
    log: deps.log,
    fetch: deps.fetch,
    sleep: deps.sleep,
    timeoutMs: deps.timeoutMs,
  });
  if (result.ok) {
    return NextResponse.json({
      fonte: "selic",
      pontos: result.points,
      cobreAte: result.coversUntil,
      cargaInicial: result.initialLoad,
      mudanca: result.change && {
        data: result.change.date,
        valorAnterior: result.change.previousValue,
        valorNovo: result.change.newValue,
      },
    });
  }
  if (result.reason === "source") {
    return error(
      502,
      "fonte-indisponivel",
      "Não foi possível atualizar a Selic agora. O último dado continua valendo.",
    );
  }
  return error(500, "erro-interno", "Erro interno ao atualizar a Selic.");
}
