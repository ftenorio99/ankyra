import {
  ASSET_CLASSES,
  type AssetClass,
  type MappingChoice,
  type PositionMapping,
} from "@ankyra/core";
import { z } from "zod";

/**
 * Contratos das rotas de posições (`/api/posicoes`). Os mesmos esquemas
 * validam o corpo no servidor e o editor no cliente, e as mensagens são as
 * frases mostradas abaixo de cada campo.
 */

/** Maior valor aceito: R$ 999.999.999.999,99. */
export const MAX_POSITION_CENTS = 99_999_999_999_999;
export const MAX_POSITIONS = 200;
/** Maior quantidade de cotas aceita (inteiro). */
export const MAX_QUANTITY = 1_000_000_000_000;
export const POSITION_ORIGINS = ["manual", "csv", "open_finance"] as const;
export type PositionOrigin = (typeof POSITION_ORIGINS)[number];
export const FIELD_PROVENANCES = ["manual", "institution"] as const;
export type FieldProvenance = (typeof FIELD_PROVENANCES)[number];

export const POSITION_MESSAGES = {
  codeRequired: "Informe o código.",
  codeTooLong: "Código com mais de 60 caracteres.",
  descriptionTooLong: "Descrição com mais de 120 caracteres.",
  valueInvalid: "Valor inválido. Use números, com vírgula para os centavos.",
  averagePriceInvalid: "Preço médio inválido. Use números maiores que zero.",
  quantityInvalid: "Quantidade inválida. Use um número inteiro maior que zero.",
  duplicateCode: "Código repetido na lista.",
} as const;

const centsSchema = (message: string, min: number) =>
  z
    .number({ error: message })
    .int({ error: message })
    .min(min, { error: message })
    .max(MAX_POSITION_CENTS, { error: message });

const valueCentsSchema = centsSchema(POSITION_MESSAGES.valueInvalid, 0);
const averagePriceCentsSchema = centsSchema(
  POSITION_MESSAGES.averagePriceInvalid,
  1,
).nullable();

const quantitySchema = z
  .number({ error: POSITION_MESSAGES.quantityInvalid })
  .int({ error: POSITION_MESSAGES.quantityInvalid })
  .min(1, { error: POSITION_MESSAGES.quantityInvalid })
  .max(MAX_QUANTITY, { error: POSITION_MESSAGES.quantityInvalid })
  .nullable();

const assetClassSchema = z.enum(ASSET_CLASSES as unknown as [AssetClass]);

const basePositionSchema = z.object({
  id: z.uuid().optional(),
  code: z
    .string({ error: POSITION_MESSAGES.codeRequired })
    .trim()
    .min(1, { error: POSITION_MESSAGES.codeRequired })
    .max(60, { error: POSITION_MESSAGES.codeTooLong }),
  description: z
    .string()
    .trim()
    .max(120, { error: POSITION_MESSAGES.descriptionTooLong })
    .optional(),
  valueCents: valueCentsSchema,
  averagePriceCents: averagePriceCentsSchema.optional(),
  quantity: quantitySchema.optional(),
});

/** Uma posição no `PUT`: os dados e a escolha de classe (RN-13). */
export const positionInputSchema = z.discriminatedUnion("mapping", [
  basePositionSchema.extend({ mapping: z.literal("automatic") }),
  basePositionSchema.extend({
    mapping: z.literal("manual"),
    assetClass: assetClassSchema.nullable(),
  }),
]);

export type PositionInput = z.input<typeof positionInputSchema>;
export type ParsedPositionInput = z.output<typeof positionInputSchema>;

export const putPositionsSchema = z.object({
  positions: z.array(positionInputSchema).max(MAX_POSITIONS),
});

/** `PATCH`: ao menos um entre valor, preço médio, quantidade e escolha de classe. */
export const positionPatchSchema = z
  .object({
    valueCents: valueCentsSchema.optional(),
    averagePriceCents: averagePriceCentsSchema.optional(),
    quantity: quantitySchema.optional(),
    mapping: z.enum(["automatic", "manual"]).optional(),
    assetClass: assetClassSchema.nullable().optional(),
  })
  .superRefine((patch, context) => {
    if (
      patch.valueCents === undefined &&
      patch.averagePriceCents === undefined &&
      patch.quantity === undefined &&
      patch.mapping === undefined
    ) {
      context.addIssue({
        code: "custom",
        message: "Informe ao menos um campo.",
        path: ["valueCents"],
      });
    }
    if (patch.mapping === "manual" && patch.assetClass === undefined) {
      context.addIssue({
        code: "custom",
        message: "Informe a classe.",
        path: ["assetClass"],
      });
    }
    if (patch.mapping !== "manual" && patch.assetClass !== undefined) {
      context.addIssue({
        code: "custom",
        message: "A classe só vale com mapeamento manual.",
        path: ["assetClass"],
      });
    }
  })
  .transform((patch): PositionPatch => ({
    ...(patch.valueCents !== undefined && { valueCents: patch.valueCents }),
    ...(patch.averagePriceCents !== undefined && {
      averagePriceCents: patch.averagePriceCents,
    }),
    ...(patch.quantity !== undefined && { quantity: patch.quantity }),
    ...(patch.mapping !== undefined && {
      choice:
        patch.mapping === "manual"
          ? { mapping: "manual", assetClass: patch.assetClass ?? null }
          : { mapping: "automatic" },
    }),
  }));

export type PositionPatch = {
  valueCents?: number;
  averagePriceCents?: number | null;
  quantity?: number | null;
  choice?: MappingChoice;
};

/** Posição como sai da API. */
export type PositionDto = {
  id: string;
  code: string;
  description: string;
  assetClass: AssetClass | null;
  mapping: PositionMapping;
  valueCents: number;
  averagePriceCents: number | null;
  quantity: number | null;
  quantitySource: FieldProvenance | null;
  averagePriceSource: FieldProvenance | null;
  origin: PositionOrigin;
  updatedAt: string;
};

export type PositionsResponse = {
  positions: PositionDto[];
  updatedAt: string | null;
};

/** Campo apontado num erro, sem o valor enviado. */
export type FieldError = { indice: number; campo: string };

/** Normaliza o código para comparar repetição: sem caixa nem espaços extras. */
export function normalizeCode(code: string): string {
  return code.trim().replace(/\s+/g, " ").toUpperCase();
}

/** Índices das posições cujo código se repete na lista (normalizado). */
export function duplicateCodeIndexes(
  items: readonly { code: string }[],
): number[] {
  const byCode = new Map<string, number[]>();
  items.forEach((item, index) => {
    const key = normalizeCode(item.code);
    byCode.set(key, [...(byCode.get(key) ?? []), index]);
  });
  return [...byCode.values()]
    .filter((indexes) => indexes.length > 1)
    .flat()
    .sort((a, b) => a - b);
}
