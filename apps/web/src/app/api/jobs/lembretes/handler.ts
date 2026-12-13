import { NextResponse } from "next/server";
import type { Database } from "../../../../db/client";
import {
  type ReminderRef,
  runRemindersJob,
} from "../../../../server/notifications/reminders-job";
import {
  type TelegramConfig,
  type TelegramSendResult,
  readTelegramConfig,
} from "../../../../server/notifications/telegram";
import { jobError, rejectJobRequest } from "../job-auth";

export type RemindersJobDeps = {
  env: Record<string, string | undefined>;
  /** Só é chamado depois da autorização: sem segredo ou sem acesso, nada toca o banco. */
  db: () => Database;
  now: () => Date;
  send?: (config: TelegramConfig, text: string) => Promise<TelegramSendResult>;
  log?: (line: string) => void;
};

const body = (refs: ReminderRef[]) =>
  refs.map((item) => ({ tipo: item.kind, chave: item.key }));

/**
 * `POST /api/jobs/lembretes` (SPEC-94): confere o segredo e envia pelo Telegram
 * o lembrete do plano e o aviso da Selic que ainda não saíram. Nem o segredo,
 * nem o token, nem o chat aparecem em resposta ou log.
 */
export async function handleRemindersJob(
  request: Request,
  deps: RemindersJobDeps,
): Promise<Response> {
  const rejected = rejectJobRequest(request, deps.env);
  if (rejected) return rejected;

  const log = deps.log ?? ((line: string) => console.log(line));
  try {
    const result = await runRemindersJob({
      db: deps.db(),
      now: deps.now(),
      telegram: readTelegramConfig(deps.env),
      domain: deps.env.ANKYRA_DOMAIN?.trim() || "localhost:3000",
      send: deps.send,
      log,
    });
    if (result.channel === "off") {
      return NextResponse.json({
        canal: "desligado",
        pendentes: body(result.pending),
      });
    }
    if (result.failed.length > 0) {
      return NextResponse.json(
        {
          erro: {
            codigo: "telegram-indisponivel",
            mensagem:
              "Não foi possível enviar pelo Telegram agora. O aviso sai na próxima execução.",
          },
          enviados: body(result.sent),
          pendentes: body(result.failed),
        },
        { status: 502 },
      );
    }
    return NextResponse.json({
      canal: "telegram",
      enviados: body(result.sent),
      pendentes: [],
    });
  } catch (error) {
    const name =
      error instanceof Error ? error.constructor.name || "Error" : typeof error;
    log(`lembretes erro-interno classe=${name}`);
    return jobError(
      500,
      "erro-interno",
      "Erro interno ao enviar os lembretes.",
    );
  }
}
