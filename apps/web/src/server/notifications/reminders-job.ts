import { and, eq, isNull, sql } from "drizzle-orm";
import type { Database } from "../../db/client";
import { monthCloses, notificationLog } from "../../db/schema";
import { readSelicSeries } from "../market-data/selic-target";
import { alvoOf } from "../plan/simulation";
import {
  type Reminder,
  type ReminderKind,
  pendingReminders,
} from "./reminders";
import {
  type TelegramConfig,
  type TelegramSendResult,
  sendTelegramMessage,
} from "./telegram";

export type ReminderRef = { kind: ReminderKind; key: string };

export type RemindersJobResult =
  | { channel: "off"; pending: ReminderRef[] }
  | {
      channel: "telegram";
      sent: ReminderRef[];
      failed: ReminderRef[];
    };

export type RemindersJobInput = {
  db: Database;
  now: Date;
  /** `null`: canal desligado (sem token ou sem chat). */
  telegram: TelegramConfig | null;
  domain: string;
  send?: (config: TelegramConfig, text: string) => Promise<TelegramSendResult>;
  log?: (line: string) => void;
};

/** Há fechamento ativo para a competência (qualquer usuário: o app tem um só). */
async function hasActiveClose(
  db: Database,
  competence: string,
): Promise<boolean> {
  const rows = await db
    .select({ id: monthCloses.id })
    .from(monthCloses)
    .where(
      and(
        eq(monthCloses.competence, competence),
        isNull(monthCloses.reopenedAt),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

async function wasSent(
  db: Pick<Database, "select">,
  ref: ReminderRef,
): Promise<boolean> {
  const rows = await db
    .select({ id: notificationLog.id })
    .from(notificationLog)
    .where(
      and(eq(notificationLog.kind, ref.kind), eq(notificationLog.key, ref.key)),
    )
    .limit(1);
  return rows.length > 0;
}

const ref = (reminder: Reminder): ReminderRef => ({
  kind: reminder.kind,
  key: reminder.key,
});

/**
 * Job dos lembretes (SPEC-94): calcula os avisos devidos, ignora os já
 * registrados e envia cada um pelo Telegram. Cada evento é conferido, enviado e
 * gravado sob `pg_advisory_xact_lock`, e a linha só entra depois do `ok`: duas
 * execuções ao mesmo tempo não repetem a mensagem, e uma falha fica para a próxima.
 */
export async function runRemindersJob(
  input: RemindersJobInput,
): Promise<RemindersJobResult> {
  const { db, now, telegram, domain } = input;
  const send = input.send ?? sendTelegramMessage;
  const log = input.log ?? ((line: string) => console.log(line));

  const [series, closed] = await Promise.all([
    readSelicSeries(db),
    hasActiveClose(db, alvoOf(now)),
  ]);
  const due = pendingReminders({ series, now, hasActiveClose: closed, domain });

  const unsent: Reminder[] = [];
  for (const reminder of due) {
    if (!(await wasSent(db, reminder))) unsent.push(reminder);
  }

  if (telegram === null) {
    log(`lembretes canal=desligado pendentes=${unsent.length}`);
    return { channel: "off", pending: unsent.map(ref) };
  }

  const sent: ReminderRef[] = [];
  const failed: ReminderRef[] = [];
  for (const reminder of unsent) {
    const outcome = await db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${`notification:${reminder.kind}:${reminder.key}`}, 0))`,
      );
      if (await wasSent(tx, reminder)) return "already" as const;
      const result = await send(telegram, reminder.text);
      if (!result.ok) return result.reason;
      await tx.insert(notificationLog).values({
        kind: reminder.kind,
        key: reminder.key,
        sentAt: now,
      });
      return "sent" as const;
    });
    if (outcome === "sent") {
      sent.push(ref(reminder));
      log(`lembretes tipo=${reminder.kind} chave=${reminder.key} enviado`);
    } else if (outcome !== "already") {
      failed.push(ref(reminder));
      log(
        `lembretes tipo=${reminder.kind} chave=${reminder.key} falhou=${outcome}`,
      );
    }
  }
  return { channel: "telegram", sent, failed };
}
