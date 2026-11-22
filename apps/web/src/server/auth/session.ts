import { getAuth } from "./auth";

/** `id` do usuário da sessão destes cabeçalhos, ou `null` sem sessão. */
export async function readSessionUserId(
  requestHeaders: Headers,
): Promise<string | null> {
  const session = await getAuth().api.getSession({ headers: requestHeaders });
  return session?.user.id ?? null;
}
