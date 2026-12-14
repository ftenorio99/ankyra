import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import {
  StdioClientTransport,
  getDefaultEnvironment,
} from "@modelcontextprotocol/client/stdio";
import { afterEach, describe, expect, it, vi } from "vitest";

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
let child: ChildProcessWithoutNullStreams | undefined;

afterEach(async () => {
  await client?.close();
  child?.kill();
  await new Promise<void>((done) => (api ? api.close(() => done()) : done()));
  client = undefined;
  child = undefined;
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

    expect(stderrLines.join("")).toBe("");
  }, 30_000);

  // O cliente do SDK descarta em silêncio as linhas que não são JSON; por isso
  // este teste fala o protocolo direto com o processo e lê o stdout bruto.
  it("o stdout só traz mensagens do protocolo, e o stderr fica vazio", async () => {
    const url = await startFakeApi([]);
    const server = spawn(
      process.execPath,
      ["--import", "tsx", "src/cli/ankyra-mcp.ts"],
      {
        cwd: WEB_ROOT,
        env: {
          ...getDefaultEnvironment(),
          ANKYRA_API_URL: url,
          ANKYRA_API_KEY: KEY,
        } as unknown as NodeJS.ProcessEnv,
      },
    );
    child = server;
    let stdout = "";
    let stderr = "";
    server.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    server.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    const closed = new Promise<void>((done) =>
      server.on("close", () => done()),
    );

    const send = (message: object) =>
      server.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
    const answered = (id: number) =>
      vi.waitFor(() => expect(stdout).toMatch(new RegExp(`"id":${id}\\b`)), {
        timeout: 10_000,
      });

    send({
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "teste", version: "1.0.0" },
      },
    });
    await answered(1);
    send({ method: "notifications/initialized" });
    const calls: [number, string, object][] = [
      [2, "get_today", {}],
      [3, "simulate_plan", { contributionCents: 500_000 }],
      [4, "simulate_plan", { contributionCents: -1 }],
    ];
    for (const [id, name, args] of calls) {
      send({ id, method: "tools/call", params: { name, arguments: args } });
      await answered(id);
    }
    server.stdin.end();
    server.kill();
    await closed;

    const lines = stdout.split("\n").filter((line) => line.trim() !== "");
    const messages = lines.map(
      (line) => JSON.parse(line) as { jsonrpc?: string; id?: number },
    );
    expect(messages.every((message) => message.jsonrpc === "2.0")).toBe(true);
    expect(messages.map((message) => message.id)).toEqual([1, 2, 3, 4]);
    expect(stderr).toBe("");
  }, 30_000);
});
