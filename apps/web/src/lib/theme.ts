export type Theme = "light" | "dark";

export const THEME_COOKIE = "theme";

/** Valor do cookie `theme`: só `light` e `dark` valem; o resto segue o sistema. */
export function parseTheme(value: string | undefined): Theme | undefined {
  return value === "light" || value === "dark" ? value : undefined;
}
