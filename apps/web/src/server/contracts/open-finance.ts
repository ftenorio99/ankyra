import { z } from "zod";

/**
 * Contratos das rotas de Open Finance (`/api/open-finance`). Os esquemas
 * validam o corpo no servidor; as mensagens de erro seguem o envelope de
 * `docs/arquitetura/api.md` (`erro.codigo`, `erro.mensagem`).
 */

export const postTokenSchema = z.object({
  itemId: z.uuid().optional(),
});

export const postConnectionsSchema = z.object({
  itemId: z.uuid(),
});

/** Conexão como sai da API, sem dados financeiros. */
export type ConnectionDto = {
  id: string;
  itemId: string;
  connectorName: string | null;
  status: string;
  executionStatus: string | null;
  imported: boolean;
  lastAcquired: boolean;
  lastRejected: number;
};

export type ConnectionCreatedResponse = {
  connection: ConnectionDto;
  imported: boolean;
  acquired: boolean;
  investments: number;
  rejected: number;
};

export type ConnectionsResponse = {
  connections: ConnectionDto[];
};

export type OpenFinanceErrorCode =
  | "nao-autenticado"
  | "agregador-nao-configurado"
  | "json-invalido"
  | "item-invalido"
  | "item-nao-autorizado"
  | "ambiente-incompativel"
  | "item-inexistente"
  | "aquisicao-falhou";

export type OpenFinanceError = {
  erro: { codigo: OpenFinanceErrorCode; mensagem: string };
};
