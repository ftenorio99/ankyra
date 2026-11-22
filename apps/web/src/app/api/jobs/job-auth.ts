import { NextResponse } from "next/server";
import {
  isAuthorizedJobRequest,
  readJobsSecret,
} from "../../../server/jobs/auth";

/** Corpo de erro dos jobs: `{ erro: { codigo, mensagem } }`. */
export function jobError(status: number, codigo: string, mensagem: string) {
  return NextResponse.json({ erro: { codigo, mensagem } }, { status });
}

/**
 * Passos 1 e 2 de toda rota de job: 503 sem `JOBS_SECRET` válido e 401 sem
 * `Authorization: Bearer <JOBS_SECRET>` exato. Devolve `null` quando a
 * requisição pode seguir. Nem o segredo nem o cabeçalho recebido aparecem na
 * resposta.
 */
export function rejectJobRequest(
  request: Request,
  env: Record<string, string | undefined>,
): Response | null {
  const secret = readJobsSecret(env);
  if (secret === null) {
    return jobError(
      503,
      "jobs-nao-configurados",
      "Os jobs não estão configurados neste servidor.",
    );
  }
  if (!isAuthorizedJobRequest(request.headers.get("authorization"), secret)) {
    return jobError(401, "nao-autorizado", "Acesso negado.");
  }
  return null;
}
