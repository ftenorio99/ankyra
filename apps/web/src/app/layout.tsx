import type { ReactNode } from "react";
import { cookies } from "next/headers";
import "@fontsource/schibsted-grotesk/latin-400.css";
import "@fontsource/schibsted-grotesk/latin-500.css";
import "@fontsource/schibsted-grotesk/latin-600.css";
import "@fontsource/schibsted-grotesk/latin-700.css";
import "../styles/tokens.css";
import "../styles/base.css";
import { parseTheme, THEME_COOKIE } from "../lib/theme";
import { readSessionTheme } from "../server/preferences/session-preferences";

export const metadata = {
  title: "Ankyra",
};

export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  // O tema sai na própria resposta: o primeiro quadro já vem certo, sem script.
  // O cookie vale primeiro; sem cookie (outro aparelho), o tema salvo do usuário.
  const raw = (await cookies()).get(THEME_COOKIE)?.value;
  const theme =
    parseTheme(raw) ??
    (raw === undefined ? await readSessionTheme() : undefined);
  return (
    <html lang="pt-BR" data-theme={theme}>
      <body>{children}</body>
    </html>
  );
}
