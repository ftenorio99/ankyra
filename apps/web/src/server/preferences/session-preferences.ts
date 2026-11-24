import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "../../db/client";
import { readSessionUserId } from "../auth/session";
import type { PreferencesDto } from "../contracts/preferences";
import { METHODOLOGY_VERSION } from "../plan/simulation";
import type { Theme } from "../../lib/theme";
import { createPreferencesRepository } from "./repository";

/** Preferências do usuário da sessão para a tela `/perfil`; redireciona sem sessão. */
export async function loadSessionPreferences(): Promise<PreferencesDto> {
  const userId = await readSessionUserId(await headers());
  // A sessão pode ter expirado entre o proxy e a página.
  if (userId === null) redirect("/entrar");
  const row = await createPreferencesRepository(getDb()).read(userId);
  return { ...row, methodologyVersion: METHODOLOGY_VERSION };
}

/**
 * Tema salvo do usuário da sessão, para o primeiro quadro quando não há
 * cookie (outro aparelho). Sem sessão, ou com `system`, devolve `undefined`.
 * Uma falha do banco vira `undefined`: o layout não pode cair por causa disso.
 */
export async function readSessionTheme(): Promise<Theme | undefined> {
  try {
    const userId = await readSessionUserId(await headers());
    if (userId === null) return undefined;
    const { theme } = await createPreferencesRepository(getDb()).read(userId);
    return theme === "light" || theme === "dark" ? theme : undefined;
  } catch {
    return undefined;
  }
}
