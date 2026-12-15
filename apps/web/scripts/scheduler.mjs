// Agendador dos jobs de dados em produção (SPEC-93). Roda como serviço `scheduler` do Compose,
// com a mesma imagem do app, e chama as rotas /api/jobs/* pela rede interna.
// Uma linha de log por execução: data e hora, job, status, duração e tentativas. Nunca o segredo nem o corpo.
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const TIME_ZONE = "America/Sao_Paulo";

/** Agenda de `docs/operations/rotina-mensal.md`, no fuso de São Paulo. */
export const SCHEDULE = [
  { job: "selic", hour: 20, minute: 0 },
  { job: "focus", hour: 10, minute: 0, weekdays: [1] },
  { job: "series-mensais", hour: 9, minute: 0, days: [3, 6] },
  { job: "open-finance", hour: 7, minute: 0 },
  // Lembrete do plano e aviso da Selic (SPEC-94): de manhã e logo depois da Selic das 20:00.
  { job: "lembretes", hour: 8, minute: 0 },
  { job: "lembretes", hour: 20, minute: 10 },
];

export const JOB_NAMES = [...new Set(SCHEDULE.map((entry) => entry.job))];

const RETRY_DELAYS_MS = [30_000, 120_000];
const REQUEST_TIMEOUT_MS = 5 * 60_000;
const RETRYABLE_STATUS = new Set([502, 503]);

const WEEKDAY_INDEX = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

/** Hora local de São Paulo de um instante: dia do mês, dia da semana (0 = domingo), hora e minuto. */
export function saoPauloClock(date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: TIME_ZONE,
      day: "numeric",
      weekday: "short",
      hour: "numeric",
      minute: "numeric",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return {
    day: Number(parts.day),
    weekday: WEEKDAY_INDEX[parts.weekday],
    hour: Number(parts.hour),
    minute: Number(parts.minute),
  };
}

/** Jobs que vencem no minuto de `date` (hora de São Paulo). */
export function dueJobs(date, schedule = SCHEDULE) {
  const clock = saoPauloClock(date);
  return schedule
    .filter(
      (entry) =>
        entry.hour === clock.hour &&
        entry.minute === clock.minute &&
        (!entry.weekdays || entry.weekdays.includes(clock.weekday)) &&
        (!entry.days || entry.days.includes(clock.day)),
    )
    .map((entry) => entry.job);
}

/**
 * Dispara um job com `POST` e o Bearer de `JOBS_SECRET`. Repete até 3 vezes (esperas de 30 s e 2 min)
 * só em erro de rede, 502 e 503; nunca em 401. Devolve `{ job, status, ok, attempts, durationMs }`.
 */
export async function runJob(job, options = {}) {
  const {
    env = process.env,
    fetchImpl = fetch,
    sleep = (ms) => new Promise((done) => setTimeout(done, ms)),
    now = () => Date.now(),
    retryDelaysMs = RETRY_DELAYS_MS,
    timeoutMs = REQUEST_TIMEOUT_MS,
  } = options;
  if (!JOB_NAMES.includes(job)) {
    throw new Error(
      `Job desconhecido: ${job}. Use um de: ${JOB_NAMES.join(", ")}.`,
    );
  }
  const secret = env.JOBS_SECRET;
  if (!secret) {
    throw new Error("JOBS_SECRET não definida.");
  }
  const baseUrl = env.JOBS_BASE_URL || "http://web:3000";
  const started = now();
  let attempts = 0;
  let status = 0;
  for (;;) {
    attempts += 1;
    try {
      const response = await fetchImpl(`${baseUrl}/api/jobs/${job}`, {
        method: "POST",
        headers: { authorization: `Bearer ${secret}` },
        signal: AbortSignal.timeout(timeoutMs),
      });
      status = response.status;
      await response.body?.cancel();
    } catch {
      status = 0;
    }
    const retryable = status === 0 || RETRYABLE_STATUS.has(status);
    if (!retryable || attempts > retryDelaysMs.length) {
      break;
    }
    await sleep(retryDelaysMs[attempts - 1]);
  }
  return {
    job,
    status,
    ok: status >= 200 && status < 300,
    attempts,
    durationMs: now() - started,
  };
}

/** Linha de log de uma execução, sem segredo nem corpo da resposta. */
export function formatResult(result, date = new Date()) {
  const when = new Intl.DateTimeFormat("sv-SE", {
    timeZone: TIME_ZONE,
    dateStyle: "short",
    timeStyle: "medium",
  }).format(date);
  const status = result.status === 0 ? "erro-de-rede" : String(result.status);
  return `${when} job=${result.job} status=${status} duracao=${result.durationMs}ms tentativas=${result.attempts}`;
}

/**
 * Arquivo de batimento do laço (SPEC-134). O healthcheck do serviço `scheduler` em
 * `deploy/prod/compose.yaml` confere a idade deste mesmo caminho: os dois precisam coincidir.
 */
export const HEARTBEAT_FILE = "/tmp/ankyra-scheduler-heartbeat";

/**
 * Grava o batimento. Uma falha vai para o log e não derruba o laço: o healthcheck
 * é quem acusa o batimento parado.
 */
export function writeHeartbeat(write = writeFileSync, date = new Date()) {
  try {
    write(HEARTBEAT_FILE, `${date.toISOString()}\n`);
    return true;
  } catch {
    console.error("Não consegui gravar o batimento do agendador.");
    return false;
  }
}

/**
 * Laço do agendador: grava o batimento, acorda a cada virada de minuto e dispara os jobs devidos.
 * `iterations` limita as voltas (só nos testes); sem ele, o laço não termina.
 */
export async function loop(env, options = {}) {
  const {
    heartbeat = writeHeartbeat,
    sleep = (ms) => new Promise((done) => setTimeout(done, ms)),
    iterations = Infinity,
    now = () => new Date(),
  } = options;
  console.log(`Agendador iniciado (${TIME_ZONE}): ${JOB_NAMES.join(", ")}.`);
  let lastMinute = -1;
  for (let turn = 0; turn < iterations; turn += 1) {
    heartbeat();
    const current = now();
    const minuteKey = Math.floor(current.getTime() / 60_000);
    if (minuteKey !== lastMinute) {
      lastMinute = minuteKey;
      for (const job of dueJobs(current)) {
        runJob(job, { env }).then(
          (result) =>
            (result.ok ? console.log : console.error)(formatResult(result)),
          () => console.error(`job=${job} falhou ao iniciar`),
        );
      }
    }
    const msToNextMinute = 60_000 - (now().getTime() % 60_000) + 50;
    await sleep(msToNextMinute);
  }
}

const isMain =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const [, , command, job] = process.argv;
  if (command === "run") {
    // Disparo manual: node apps/web/scripts/scheduler.mjs run selic
    try {
      const result = await runJob(job, { env: process.env });
      (result.ok ? console.log : console.error)(formatResult(result));
      process.exit(result.ok ? 0 : 1);
    } catch (error) {
      console.error(
        error instanceof Error ? error.message : "Falha ao disparar o job.",
      );
      process.exit(2);
    }
  } else if (!process.env.JOBS_SECRET) {
    console.error("JOBS_SECRET não definida; o agendador não sobe.");
    process.exit(1);
  } else {
    await loop(process.env);
  }
}
