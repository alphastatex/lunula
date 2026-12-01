import { describe, expect, it, vi } from "vitest";
import {
  getTelegramWebhook,
  setTelegramWebhook,
} from "../../worker/src/api/admin/telegram.js";

const SECRET = "s".repeat(32);
const env = { BOT_TOKEN: "123:abc", TELEGRAM_WEBHOOK_SECRET: SECRET };

function telegramMock(info = { url: "", pending_update_count: 0 }) {
  const calls = [];
  const fetcher = vi.fn(async (input, init) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.endsWith("/setWebhook")) {
      return new Response(JSON.stringify({ ok: true, result: true }));
    }
    if (url.endsWith("/getWebhookInfo")) {
      return new Response(JSON.stringify({ ok: true, result: info }));
    }
    return new Response(JSON.stringify({ ok: false }), { status: 400 });
  });
  return { calls, fetcher };
}

describe("Telegram webhook через Worker", () => {
  it("ставит вебхук на origin запроса с секретом", async () => {
    const { calls, fetcher } = telegramMock({
      url: "https://lunula.example.com/api/telegram/webhook",
      pending_update_count: 0,
      allowed_updates: ["message", "callback_query"],
      ip_address: "149.154.160.1",
    });
    const request = new Request(
      "https://lunula.example.com/api/admin/telegram/webhook",
      { method: "POST" },
    );

    const { body } = await setTelegramWebhook(env, request, fetcher);

    const setCall = calls.find((call) => call.url.endsWith("/setWebhook"));
    const payload = JSON.parse(setCall.init.body);
    expect(payload.url).toBe(
      "https://lunula.example.com/api/telegram/webhook",
    );
    expect(payload.secret_token).toBe(SECRET);
    expect(payload.allowed_updates).toEqual(["message", "callback_query"]);
    expect(body.ok).toBe(true);
    expect(body.webhook.pendingUpdateCount).toBe(0);
    expect(body.webhook).not.toHaveProperty("ip_address");
  });

  it("не ставит вебхук без секрета", async () => {
    const { fetcher } = telegramMock();
    const request = new Request(
      "https://lunula.example.com/api/admin/telegram/webhook",
      { method: "POST" },
    );

    await expect(
      setTelegramWebhook({ BOT_TOKEN: "123:abc" }, request, fetcher),
    ).rejects.toMatchObject({ code: "UNAVAILABLE" });
  });

  it("отклоняет не-HTTPS вне localhost", async () => {
    const { fetcher } = telegramMock();
    const request = new Request(
      "http://lunula.example.com/api/admin/telegram/webhook",
      { method: "POST" },
    );

    await expect(setTelegramWebhook(env, request, fetcher)).rejects.toMatchObject(
      { code: "VALIDATION" },
    );
  });

  it("возвращает статус без токена-бота как 503", async () => {
    const { fetcher } = telegramMock();
    await expect(getTelegramWebhook({}, fetcher)).rejects.toMatchObject({
      code: "UNAVAILABLE",
    });
  });
});
