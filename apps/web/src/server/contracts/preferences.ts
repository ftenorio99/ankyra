import { z } from "zod";

/**
 * Contrato de `/api/preferencias` (SPEC-50). Os limites de RN-09 e o teto de
 * dinheiro ficam aqui, porque são validação de entrada, não cálculo.
 */

/** Maior valor aceito: R$ 999.999.999.999,99, o mesmo teto do aporte. */
export const MAX_PREFERENCE_CENTS = 99_999_999_999_999;

export const THEME_CHOICES = ["system", "light", "dark"] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number];

const centsFrom = (minimum: number) =>
  z.number().int().min(minimum).max(MAX_PREFERENCE_CENTS);

/**
 * Atualização parcial: ao menos um campo, e nenhum campo fora da lista. A
 * ordem mínima pode ser 0 (desliga o corte de RN-09); o múltiplo começa em 1
 * centavo, porque 0 não arredonda nada e divide por zero.
 */
export const patchPreferencesSchema = z
  .object({
    theme: z.enum(THEME_CHOICES).optional(),
    defaultContributionCents: centsFrom(0).optional(),
    minOrderCents: centsFrom(0).optional(),
    roundLotCents: centsFrom(1).optional(),
    // Reserva (SPEC-114): sai do aporte sugerido pelo saldo (RN-27).
    reserveCents: centsFrom(0).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "corpo vazio",
  });

export type PreferencesPatch = z.infer<typeof patchPreferencesSchema>;

/** Resposta de `GET` e `PATCH`: as preferências gravadas e a versão em uso. */
export type PreferencesDto = {
  theme: ThemeChoice;
  defaultContributionCents: number;
  minOrderCents: number;
  roundLotCents: number;
  reserveCents: number;
  methodologyVersion: string;
};
