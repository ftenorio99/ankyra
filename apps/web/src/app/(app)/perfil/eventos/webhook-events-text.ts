import type {
  WebhookEventDto,
  WebhookEventErrorCode,
} from "../../../../server/contracts/open-finance";

/** Textos da tela de eventos do Open Finance (SPEC-119). */
export const WEBHOOK_EVENTS_TEXT = {
  title: "Eventos do Open Finance · Ankyra",
  back: "← Voltar para o Perfil",
  heading: "Eventos do Open Finance",
  intro: "Os 50 avisos mais recentes das suas instituições.",
  listLabel: "Eventos",
  empty: "Nenhum evento recebido.",
  connect: "Conectar uma instituição",
  unnamedInstitution: "Instituição sem nome",
  reprocess: "Reprocessar",
  reprocessing: "Reprocessando…",
  notReprocessable: "Este evento não pode mais ser reprocessado.",
  reprocessFailed: "Não foi possível reprocessar agora. Tente de novo.",
} as const;

const EVENT_LABELS: Record<string, string> = {
  "item/updated": "Atualização da conexão",
  "item/created": "Conexão criada",
  "item/error": "Erro na conexão",
  "item/waiting_user_input": "Conexão aguardando você",
  "item/login_succeeded": "Login confirmado",
};

const STATUS_LABELS: Record<WebhookEventDto["status"], string> = {
  processed: "Processado",
  processing: "Em processamento",
  failed: "Falhou",
};

const ERROR_LABELS: Record<WebhookEventErrorCode, string> = {
  "rate-limited": "O Open Finance limitou as consultas. Tente mais tarde.",
  "provider-error": "O Open Finance respondeu com erro.",
  "item-not-found": "A conexão não existe mais na instituição.",
  "item-rejected": "A conexão não pertence a este ambiente.",
  "sync-failed": "Não foi possível concluir a sincronização.",
  "processing-timeout": "O processamento não terminou em 15 minutos.",
};

/** Tipo do evento em português; o texto bruto nunca aparece. */
export function eventLabel(event: string): string {
  return EVENT_LABELS[event] ?? "Outro aviso";
}

export function statusLabel(status: WebhookEventDto["status"]): string {
  return STATUS_LABELS[status];
}

export function errorLabel(code: WebhookEventErrorCode): string {
  return ERROR_LABELS[code];
}

const SAO_PAULO_DATE_TIME = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** "Recebido em 13/12/2026 às 14:05 · 2 tentativas", no fuso de São Paulo. */
export function receivedLine(receivedAt: string, attempts: number): string {
  const parts = Object.fromEntries(
    SAO_PAULO_DATE_TIME.formatToParts(new Date(receivedAt)).map((part) => [
      part.type,
      part.value,
    ]),
  );
  const tries = attempts === 1 ? "1 tentativa" : `${attempts} tentativas`;
  return `Recebido em ${parts.day}/${parts.month}/${parts.year} às ${parts.hour}:${parts.minute} · ${tries}`;
}
