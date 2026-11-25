import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

// `fetch` falso para o job das séries mensais: responde a cada fonte pelas
// respostas gravadas em packages/market-data/test/fixtures (ver LEIAME.md). Não
// há rede. Filtra as séries do SGS pela janela pedida, como a fonte faz.

export const FIXTURES = resolve(
  __dirname,
  "../../../packages/market-data/test/fixtures",
);

export function fixtureText(name: string): string {
  return readFileSync(resolve(FIXTURES, name), "utf-8");
}

function fixtureJson(name: string): unknown {
  return JSON.parse(fixtureText(name));
}

/** `DD/MM/AAAA` para `AAAA-MM-DD`. */
function brToIso(value: string): string {
  const [day, month, year] = value.split("/");
  return `${year}-${month}-${day}`;
}

function sgsWindow(url: string, points: { data: string; valor: string }[]) {
  const parsed = new URL(url);
  const start = brToIso(parsed.searchParams.get("dataInicial") ?? "01/01/1900");
  const end = brToIso(parsed.searchParams.get("dataFinal") ?? "31/12/2999");
  return points.filter((point) => {
    const iso = brToIso(point.data);
    return iso >= start && iso <= end;
  });
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export type SourceFakeOptions = {
  /** Chamadas registradas: a URL, e nas da Anbima, a data pedida. */
  calls?: string[];
  /** Respostas para uma fonte que deve falhar: pelo nome do trecho da URL. */
  fail?: (url: string) => Response | Error | null;
  /** Remove da resposta do SGS 3696 os pontos com data a partir desta (`AAAA-MM-DD`). */
  ptaxCutoff?: string;
  /** Remove da resposta do SGS 13522 os pontos com data a partir desta (`AAAA-MM-DD`). */
  ipcaCutoff?: string;
  /** Pontos a mais no fim da resposta do SGS 13522 (ex.: um do mês corrente), antes do filtro da janela. */
  ipcaExtra?: { data: string; valor: string }[];
};

/** `fetch` falso com as respostas gravadas das cinco fontes. */
export function monthlySourcesFetch(
  options: SourceFakeOptions = {},
): typeof fetch {
  const calls = options.calls ?? [];
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const failure = options.fail?.(url);
    if (failure instanceof Error) throw failure;
    if (failure) return failure;

    if (url.includes("bcdata.sgs.4391")) {
      calls.push(url);
      return json(
        sgsWindow(
          url,
          fixtureJson("sgs-4391-2025-10-2026-11-22.json") as never,
        ),
      );
    }
    if (url.includes("bcdata.sgs.3696")) {
      calls.push(url);
      let points = sgsWindow(
        url,
        fixtureJson("sgs-3696-2025-10-2026-11-22.json") as never,
      );
      if (options.ptaxCutoff) {
        const cutoff = options.ptaxCutoff;
        points = points.filter((point) => brToIso(point.data) < cutoff);
      }
      return json(points);
    }
    if (url.includes("bcdata.sgs.13522")) {
      calls.push(url);
      let points = sgsWindow(url, [
        ...(fixtureJson("sgs-13522-2025-10-2026-11-22.json") as {
          data: string;
          valor: string;
        }[]),
        ...(options.ipcaExtra ?? []),
      ]);
      if (options.ipcaCutoff) {
        const cutoff = options.ipcaCutoff;
        points = points.filter((point) => brToIso(point.data) < cutoff);
      }
      return json(points);
    }
    if (url.includes("ima-sh-down")) {
      const compact =
        new URLSearchParams(String(init?.body ?? "")).get("Dt_Ref_Ver") ?? "";
      const date = `${compact.slice(0, 4)}-${compact.slice(4, 6)}-${compact.slice(6, 8)}`;
      calls.push(date);
      const file = resolve(FIXTURES, `anbima-${date}.csv`);
      const body = existsSync(file)
        ? readFileSync(file)
        : Buffer.from("Não há dados para a data informada\n", "latin1");
      return new Response(body, { status: 200 });
    }
    if (url.includes("finance.yahoo.com")) {
      calls.push(url);
      const file = url.includes("%5EBVSP")
        ? "yahoo-bvsp-2025-10-2026-11-22.json"
        : "yahoo-vt-2025-10-2026-11-22.json";
      return json(fixtureJson(file));
    }
    return new Response("", { status: 404 });
  }) as typeof fetch;
}
