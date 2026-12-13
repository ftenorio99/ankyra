import { z } from "zod";

/** Resposta do `sendMessage` do Telegram: só o `ok` interessa. */
const sendMessageResponse = z.object({ ok: z.literal(true) });

export type TelegramConfig = { token: string; chatId: string };

export type TelegramSendResult =
  | { ok: true }
  | { ok: false; reason: "http" | "network" | "timeout" | "schema" };

export type TelegramSendOptions = {
  fetch?: typeof fetch;
  timeoutMs?: number;
};

const DEFAULT_TIMEOUT_MS = 10_000;

/**
 * Lê o canal do ambiente (SPEC-94). Sem `TELEGRAM_BOT_TOKEN` ou sem
 * `TELEGRAM_CHAT_ID`, o canal está desligado (`null`).
 */
export function readTelegramConfig(
  env: Record<string, string | undefined>,
): TelegramConfig | null {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = env.TELEGRAM_CHAT_ID?.trim();
  if (!token || !chatId) return null;
  return { token, chatId };
}

/**
 * Envia um texto simples (sem HTML nem Markdown) pelo `sendMessage`. Nunca
 * lança: devolve o motivo da falha. O token e o chat não aparecem no resultado.
 */
export async function sendTelegramMessage(
  config: TelegramConfig,
  text: string,
  options: TelegramSendOptions = {},
): Promise<TelegramSendResult> {
  const fetchImpl = options.fetch ?? fetch;
  let response: Response;
  try {
    response = await fetchImpl(
      `https://api.telegram.org/bot${config.token}/sendMessage`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chat_id: config.chatId,
          text,
          disable_web_page_preview: true,
        }),
        signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
      },
    );
  } catch (error) {
    const isTimeout =
      error instanceof DOMException && error.name === "TimeoutError";
    return { ok: false, reason: isTimeout ? "timeout" : "network" };
  }
  if (!response.ok) {
    await response.body?.cancel();
    return { ok: false, reason: "http" };
  }
  const body: unknown = await response.json().catch(() => null);
  return sendMessageResponse.safeParse(body).success
    ? { ok: true }
    : { ok: false, reason: "schema" };
}
