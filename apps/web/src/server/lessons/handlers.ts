import { NextResponse } from "next/server";
import { lessonReadBodySchema } from "../contracts/lessons";
import { findLesson, listLessons } from "./lesson-files";
import { buildLessonsOverview } from "./progress";
import type { LessonReadsRepository } from "./repository";

/** Dependências de `/api/aprender`, injetadas pela rota e pelos testes. */
export type LessonsDeps = {
  /** Usuário da sessão; `null` sem sessão. */
  getUserId: () => Promise<string | null>;
  repository: LessonReadsRepository;
  now?: () => Date;
  log?: (line: string) => void;
};

const NO_STORE = { "Cache-Control": "no-store" };

// As mensagens nunca repetem o slug nem o corpo.
const ERRORS = {
  "nao-autenticado": [401, "Entre para continuar."],
  "licao-inexistente": [404, "Esta lição não existe."],
  "json-invalido": [400, "O corpo da requisição não é um JSON válido."],
  "dados-invalidos": [422, "Envie só o campo read, com true ou false."],
  "banco-indisponivel": [503, "O banco de dados não está respondendo."],
} as const;

function errorResponse(code: keyof typeof ERRORS): Response {
  const [status, mensagem] = ERRORS[code];
  return NextResponse.json(
    { erro: { codigo: code, mensagem } },
    { status, headers: NO_STORE },
  );
}

/**
 * Roda o handler e converte qualquer falha do banco em 503. Só a classe do
 * erro vai para o log: nem o slug, nem o usuário, nem o corpo.
 */
async function guarded(
  deps: LessonsDeps,
  run: () => Promise<Response>,
): Promise<Response> {
  const log = deps.log ?? ((line: string) => console.warn(line));
  try {
    return await run();
  } catch (error) {
    const name =
      error instanceof Error ? error.constructor.name || "Error" : typeof error;
    log(`aprender banco=indisponivel classe=${name}`);
    return errorResponse("banco-indisponivel");
  }
}

/** `GET /api/aprender`: as lições com a leitura de cada uma e o progresso. */
export function handleGetLessons(deps: LessonsDeps): Promise<Response> {
  return guarded(deps, async () => {
    const userId = await deps.getUserId();
    if (userId === null) return errorResponse("nao-autenticado");
    const reads = await deps.repository.listReads(userId);
    return NextResponse.json(buildLessonsOverview(listLessons(), reads), {
      status: 200,
      headers: NO_STORE,
    });
  });
}

/**
 * `POST /api/aprender/:licao/lida`: marca (`{ "read": true }`) ou desmarca a
 * lição. Idempotente nos dois sentidos. Nada é gravado antes de a lição e o
 * corpo serem validados.
 */
export function handlePostLessonRead(
  request: Request,
  slug: string,
  deps: LessonsDeps,
): Promise<Response> {
  return guarded(deps, async () => {
    const userId = await deps.getUserId();
    if (userId === null) return errorResponse("nao-autenticado");
    const lesson = findLesson(slug);
    if (lesson === null) return errorResponse("licao-inexistente");

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return errorResponse("json-invalido");
    }
    const parsed = lessonReadBodySchema.safeParse(body);
    if (!parsed.success) return errorResponse("dados-invalidos");

    let readAt: string | null = null;
    if (parsed.data.read) {
      const mark = await deps.repository.markRead(
        userId,
        lesson.slug,
        (deps.now ?? (() => new Date()))(),
      );
      readAt = mark.readAt.toISOString();
    } else {
      await deps.repository.unmarkRead(userId, lesson.slug);
    }
    return NextResponse.json(
      { slug: lesson.slug, read: parsed.data.read, readAt },
      { status: 200, headers: NO_STORE },
    );
  });
}
