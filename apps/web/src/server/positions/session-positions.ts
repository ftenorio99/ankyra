import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { PositionsResponse } from "../contracts/positions";
import { getDb } from "../../db/client";
import { readSessionUserId } from "../auth/session";
import { toPositionsResponse } from "./handlers";
import { listPositions } from "./repository";

/** Posições do usuário da sessão, para as telas lerem no servidor. */
export async function loadSessionPositions(): Promise<PositionsResponse> {
  const userId = await readSessionUserId(await headers());
  // O proxy já barra sem sessão; aqui a sessão pode ter expirado no meio.
  if (userId === null) redirect("/entrar");
  return toPositionsResponse(await listPositions(getDb(), userId));
}
