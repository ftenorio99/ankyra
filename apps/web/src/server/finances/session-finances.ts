import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "../../db/client";
import { readSessionUserId } from "../auth/session";
import type { FinancesDto } from "../contracts/finances";
import { readPluggyEnvironment } from "../open-finance/config";
import { loadFinances } from "./service";

/** Finanças do usuário da sessão, para as telas lerem no servidor. */
export async function loadSessionFinances(
  now: Date = new Date(),
): Promise<FinancesDto> {
  const userId = await readSessionUserId(await headers());
  // O proxy já barra sem sessão; aqui a sessão pode ter expirado no meio.
  if (userId === null) redirect("/entrar");
  return loadFinances(getDb(), userId, {
    environment: readPluggyEnvironment(),
    now,
  });
}
