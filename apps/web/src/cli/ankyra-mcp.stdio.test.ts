import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import {
  StdioClientTransport,
  getDefaultEnvironment,
} from "@modelcontextprotocol/client/stdio";
import { afterEach, describe, expect, it } from "vitest";

const KEY = `ank_${"D".repeat(43)}`;
const WEB_ROOT = resolve(__dirname, "../..");

type Seen = {
  method?: string;
  url?: string;
  authorization?: string;
  body: string;
};

let api: Server | undefined;
let client: Client | undefined;

afterEach(async () => {
  await client?.close();
  await new Promise<void>((done) => (api ? api.close(() => done()) : done()));
  client = undefined;
  api = undefined;
});

/** API falsa local: guarda o que recebeu e responde com um JSON fixo. */
async function startFakeApi(seen: Seen[]): Promise<string> {
  api = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      seen.push({
        method: request.method,
        url: request.url,
        authorization: request.headers.authorization,
        body: Buffer.concat(chunks).toString("utf8"),
      });
      const body =
        request.url === "/api/hoje"
          ? { competence: "2026-12", totalCents: 4_000_000 }
          : { contributionCents: 500_000, orders: [] };
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify(body));
    });
  });
  await new Promise<void>((done) => api!.listen(0, "127.0.0.1", done));
  return `http://127.0.0.1:${(api.address() as AddressInfo).port}`;
}

describe("servidor MCP por stdio (SPEC-96 CA12)", () => {
  it("liga como processo, lista as seis ferramentas e responde a get_today e simulate_plan", async () => {
    const seen: Seen[] = [];
    const url = await startFakeApi(seen);
    const transportErrors: Error[] = [];
    const stderrLines: string[] = [];

    const transport = new StdioClientTransport({
      command: process.execPath,
      args: ["--import", "tsx", "src/cli/ankyra-mcp.ts"],
      cwd: WEB_ROOT,
      env: {
        ...getDefaultEnvironment(),
        ANKYRA_API_URL: url,
        ANKYRA_API_KEY: KEY,
      },
      stderr: "pipe",
    });
    transport.stderr?.on("data", (chunk: Buffer) =>
      stderrLines.push(chunk.toString("utf8")),
    );
    // Uma linha do stdout que não seja mensagem do protocolo chega aqui.
    transport.onerror = (error) => transportErrors.push(error);

    client = new Client({ name: "teste", version: "1.0.0" });
    await client.connect(transport);

    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual(
      [
        "get_evolution",
        "get_month_close",
        "get_positions",
        "get_today",
        "list_month_closes",
        "simulate_plan",
      ].sort(),
    );

    const today = await client.callTool({ name: "get_today", arguments: {} });
    expect(today.isError).toBeFalsy();
    expect(JSON.parse((today.content as { text: string }[])[0]!.text)).toEqual({
      competence: "2026-12",
      totalCents: 4_000_000,
    });

    const plan = await client.callTool({
      name: "simulate_plan",
      arguments: { contributionCents: 500_000 },
    });
    expect(plan.isError).toBeFalsy();

    expect(seen.map((request) => `${request.method} ${request.url}`)).toEqual([
      "GET /api/hoje",
      "POST /api/plano/simular",
    ]);
    expect(
      seen.every((request) => request.authorization === `Bearer ${KEY}`),
    ).toBe(true);
    expect(JSON.parse(seen[1]!.body)).toEqual({ contributionCents: 500_000 });

    expect(transportErrors).toEqual([]);
    expect(stderrLines.join("")).not.toContain(KEY);
  }, 30_000);
});
