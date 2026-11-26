import { describe, expect, it, vi } from "vitest";
import {
  handleGetLessons,
  handlePostLessonRead,
  type LessonsDeps,
} from "./handlers";
import type { LessonReadsRepository } from "./repository";

const SLUG = "01-o-desafio-do-investidor-brasileiro";
const NOW = new Date("2026-11-26T12:00:00.000Z");

/** Repositório em memória, com a mesma idempotência do banco. */
function fakeRepository(initial: Record<string, Date> = {}) {
  const rows = new Map(Object.entries(initial));
  const repository = {
    listReads: vi.fn(async () =>
      [...rows].map(([slug, readAt]) => ({ slug, readAt })),
    ),
    markRead: vi.fn(async (_: string, slug: string, now: Date) => {
      if (!rows.has(slug)) rows.set(slug, now);
      return { slug, readAt: rows.get(slug)! };
    }),
    unmarkRead: vi.fn(async (_: string, slug: string) => {
      rows.delete(slug);
    }),
  } satisfies LessonReadsRepository;
  return { rows, repository };
}

function deps(overrides: Partial<LessonsDeps> = {}): LessonsDeps {
  return {
    getUserId: async () => "usuario",
    repository: fakeRepository().repository,
    now: () => NOW,
    log: () => {},
    ...overrides,
  };
}

function post(body: string): Request {
  return new Request("http://localhost/api/aprender/x/lida", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
}

const failing: LessonReadsRepository = {
  listReads: async () => {
    throw new TypeError(`falha com ${SLUG}`);
  },
  markRead: async () => {
    throw new TypeError(`falha com ${SLUG}`);
  },
  unmarkRead: async () => {
    throw new TypeError(`falha com ${SLUG}`);
  },
};

describe("GET /api/aprender (SPEC-78 CA4)", () => {
  it("responde as 8 lições com a leitura de cada uma e o progresso", async () => {
    const { repository } = fakeRepository({ [SLUG]: NOW });
    const response = await handleGetLessons(deps({ repository }));
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body = await response.json();
    expect(body.total).toBe(8);
    expect(body.readCount).toBe(1);
    expect(body.lessons).toHaveLength(8);
    expect(body.lessons[0]).toEqual({
      slug: SLUG,
      order: 1,
      title: "O desafio do investidor brasileiro",
      summary: expect.any(String),
      read: true,
      readAt: NOW.toISOString(),
    });
    expect(body.lessons[1]).toMatchObject({ read: false, readAt: null });
  });

  it("sem sessão responde 401", async () => {
    const response = await handleGetLessons(
      deps({ getUserId: async () => null }),
    );
    expect(response.status).toBe(401);
    expect((await response.json()).erro.codigo).toBe("nao-autenticado");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("com o banco fora responde 503 e registra só a classe do erro", async () => {
    const log = vi.fn();
    const response = await handleGetLessons(deps({ repository: failing, log }));
    expect(response.status).toBe(503);
    expect((await response.json()).erro.codigo).toBe("banco-indisponivel");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(log.mock.calls).toEqual([
      ["aprender banco=indisponivel classe=TypeError"],
    ]);
  });
});

describe("POST /api/aprender/:licao/lida (SPEC-78 CA5)", () => {
  it("marca como lida e, ao repetir, mantém uma linha e o mesmo instante", async () => {
    const { rows, repository } = fakeRepository();
    const first = await handlePostLessonRead(
      post('{"read":true}'),
      SLUG,
      deps({ repository }),
    );
    expect(first.status).toBe(200);
    expect(first.headers.get("Cache-Control")).toBe("no-store");
    const expected = { slug: SLUG, read: true, readAt: NOW.toISOString() };
    expect(await first.json()).toEqual(expected);

    const again = await handlePostLessonRead(
      post('{"read":true}'),
      SLUG,
      deps({ repository, now: () => new Date("2026-12-01T00:00:00Z") }),
    );
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual(expected);
    expect(rows.size).toBe(1);
  });

  it("desmarca, também quando não havia marca", async () => {
    const { rows, repository } = fakeRepository({ [SLUG]: NOW });
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await handlePostLessonRead(
        post('{"read":false}'),
        SLUG,
        deps({ repository }),
      );
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        slug: SLUG,
        read: false,
        readAt: null,
      });
      expect(rows.size).toBe(0);
    }
  });
});

describe("POST /api/aprender/:licao/lida: recusas (SPEC-78 CA6)", () => {
  async function refused(
    slug: string,
    body: string,
    overrides: Partial<LessonsDeps> = {},
  ) {
    const { rows, repository } = fakeRepository();
    const response = await handlePostLessonRead(
      post(body),
      slug,
      deps({ repository, ...overrides }),
    );
    expect(repository.markRead).not.toHaveBeenCalled();
    expect(repository.unmarkRead).not.toHaveBeenCalled();
    expect(rows.size).toBe(0);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    return [response.status, (await response.json()).erro.codigo];
  }

  it.each(["09-nao-existe", "", "../x", `${SLUG}.md`, "<script>"])(
    "404 para o slug %j",
    async (slug) => {
      expect(await refused(slug, '{"read":true}')).toEqual([
        404,
        "licao-inexistente",
      ]);
    },
  );

  it.each(["", "nao é json", "{read:true}"])(
    "400 para o corpo %j",
    async (body) => {
      expect(await refused(SLUG, body)).toEqual([400, "json-invalido"]);
    },
  );

  it.each(["{}", '{"read":"sim"}', '{"read":true,"x":1}', "null", "[true]"])(
    "422 para o corpo %j",
    async (body) => {
      expect(await refused(SLUG, body)).toEqual([422, "dados-invalidos"]);
    },
  );

  it("401 sem sessão", async () => {
    expect(
      await refused(SLUG, '{"read":true}', { getUserId: async () => null }),
    ).toEqual([401, "nao-autenticado"]);
  });

  it("503 com o banco fora, sem o slug no log", async () => {
    const log = vi.fn();
    const response = await handlePostLessonRead(
      post('{"read":true}'),
      SLUG,
      deps({ repository: failing, log }),
    );
    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(log.mock.calls.join()).not.toContain(SLUG);
  });
});
