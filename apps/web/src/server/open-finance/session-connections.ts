import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "../../db/client";
import { readSessionUserId } from "../auth/session";
import type { ConnectionDto } from "../contracts/open-finance";
import { toConnectionDto } from "./handlers";
import { listConnections } from "./repository";

/** Conexões do usuário da sessão, para as telas lerem no servidor. */
export async function loadSessionConnections(): Promise<ConnectionDto[]> {
  const userId = await readSessionUserId(await headers());
  // O proxy já barra sem sessão; aqui a sessão pode ter expirado no meio.
  if (userId === null) redirect("/entrar");
  return (await listConnections(getDb(), userId)).map(toConnectionDto);
}
