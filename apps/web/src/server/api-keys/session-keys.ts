import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "../../db/client";
import { readSessionUserId } from "../auth/session";
import type { ApiKeyDto } from "../contracts/api-keys";
import { createApiKeysRepository } from "./repository";

/** Chaves ativas do usuário da sessão, para a tela `/perfil`; redireciona sem sessão. */
export async function loadSessionApiKeys(): Promise<ApiKeyDto[]> {
  const userId = await readSessionUserId(await headers());
  // A sessão pode ter expirado entre o proxy e a página.
  if (userId === null) redirect("/entrar");
  const rows = await createApiKeysRepository(getDb()).listActive(userId);
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    scope: "read",
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  }));
}
