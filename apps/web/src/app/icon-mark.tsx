import { BRAND_BACKGROUND, BRAND_INK } from "./brand";

/**
 * Marca tipográfica dos ícones: o "Â" em fundo de tinta.
 * `inset` é a fração da largura reservada como margem (a versão maskable precisa da zona segura).
 */
export function IconMark({ size, inset }: { size: number; inset: number }) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: BRAND_INK,
        color: BRAND_BACKGROUND,
        fontSize: Math.round(size * (1 - inset * 2) * 0.72),
        fontWeight: 700,
      }}
    >
      Â
    </div>
  );
}
