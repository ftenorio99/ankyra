import { describe, expect, it, vi } from "vitest";
import { readTelegramConfig, sendTelegramMessage } from "./telegram";

const CONFIG = { token: "123456:token-secreto-de-teste", chatId: "987654321" };

function fakeFetch(response: Response | Error) {
  return vi.fn<typeof fetch>(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
}

describe("readTelegramConfig (SPEC-94)", () => {
  it("CA7: sem token ou sem chat, o canal está desligado", () => {
    expect(readTelegramConfig({})).toBeNull();
    expect(readTelegramConfig({ TELEGRAM_BOT_TOKEN: "x" })).toBeNull();
    expect(readTelegramConfig({ TELEGRAM_CHAT_ID: "1" })).toBeNull();
    expect(
      readTelegramConfig({ TELEGRAM_BOT_TOKEN: " ", TELEGRAM_CHAT_ID: "1" }),
    ).toBeNull();
  });

  it("com os dois, devolve a configuração", () => {
    expect(
      readTelegramConfig({
        TELEGRAM_BOT_TOKEN: CONFIG.token,
        TELEGRAM_CHAT_ID: CONFIG.chatId,
      }),
    ).toStrictEqual(CONFIG);
  });
});

describe("sendTelegramMessage (SPEC-94)", () => {
  it("faz POST no sendMessage com chat e texto simples", async () => {
    const fetch = fakeFetch(Response.json({ ok: true, result: {} }));
    await expect(
      sendTelegramMessage(CONFIG, "olá", { fetch }),
    ).resolves.toStrictEqual({ ok: true });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe(`https://api.telegram.org/bot${CONFIG.token}/sendMessage`);
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toStrictEqual({
      chat_id: CONFIG.chatId,
      text: "olá",
      disable_web_page_preview: true,
    });
  });

  it.each([
    ["http", new Response("{}", { status: 401 })],
    ["schema", Response.json({ ok: false })],
    ["network", new TypeError("fetch failed")],
    ["timeout", new DOMException("tempo", "TimeoutError")],
  ] as const)(
    "CA6: falha %s vira resultado, sem lançar e sem o token",
    async (reason, response) => {
      const result = await sendTelegramMessage(CONFIG, "olá", {
        fetch: fakeFetch(response),
      });
      expect(result).toStrictEqual({ ok: false, reason });
      expect(JSON.stringify(result)).not.toContain(CONFIG.token);
    },
  );
});
