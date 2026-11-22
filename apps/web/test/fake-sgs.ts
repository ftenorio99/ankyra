import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** Resposta falsa do SGS, com só o que o cliente usa. */
export function sgsResponse(body: unknown, status = 200): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
  } as unknown as Response;
}

/** Corpo gravado de `packages/market-data/test/fixtures/`. */
export function sgsFixture(name: string): unknown {
  return JSON.parse(
    readFileSync(
      fileURLToPath(
        new URL(
          `../../../packages/market-data/test/fixtures/${name}`,
          import.meta.url,
        ),
      ),
      "utf8",
    ),
  );
}

/** Respostas gravadas da #20: as duas janelas de 2010 até hoje. */
export function recordedSelicResponses(): Response[] {
  return [
    sgsResponse(sgsFixture("sgs-432-2010-2019.json")),
    sgsResponse(sgsFixture("sgs-432-2020-2026.json")),
  ];
}

/** Ponto no formato do SGS (`DD/MM/AAAA`). */
export function sgsPoint(date: string, valor: string) {
  const [year, month, day] = date.split("-");
  return { data: `${day}/${month}/${year}`, valor };
}

/**
 * `fetch` falso: devolve as respostas na ordem (ou chama a função de cada
 * posição) e guarda as URLs. Chamada além da lista falha o teste.
 */
export function fakeFetch(
  responses: Array<Response | (() => Response | Promise<Response>)>,
) {
  const urls: string[] = [];
  const impl = (async (input: string | URL | Request) => {
    urls.push(String(input));
    const next = responses[urls.length - 1];
    if (next === undefined) throw new Error("chamada além das respostas");
    return typeof next === "function" ? next() : next;
  }) as unknown as typeof fetch;
  return { fetch: impl, urls };
}
