import { describe, expect, it } from "vitest";
import { resolveIdentity } from "../../worker/src/lib/identity.js";

const local = "http://127.0.0.1:8787/api/appointments";
const remote = "https://lunula.example.workers.dev/api/appointments";

describe("resolveIdentity", () => {
  it("разрешает dev-клиент только при явном флаге на localhost", async () => {
    const result = await resolveIdentity(new Request(local), {
      ENVIRONMENT: "development",
      ALLOW_DEV_BOOKING: "true",
    });
    expect(result).toEqual({ ok: true, source: "dev", user: null });
  });

  it("без ALLOW_DEV_BOOKING dev-bypass выключен", async () => {
    const result = await resolveIdentity(new Request(local), {
      ENVIRONMENT: "development",
    });
    expect(result.ok).toBe(false);
  });

  it("не разрешает dev-клиент на удалённом хосте", async () => {
    const result = await resolveIdentity(new Request(remote), {
      ENVIRONMENT: "development",
      ALLOW_DEV_BOOKING: "true",
    });
    expect(result.ok).toBe(false);
  });

  it("в production без initData отказывает", async () => {
    const result = await resolveIdentity(new Request(remote), {
      ENVIRONMENT: "production",
    });
    expect(result.ok).toBe(false);
  });

  it("initData без настроенного токена — отказ", async () => {
    const request = new Request(remote, {
      headers: { "X-Telegram-Init-Data": "auth_date=1&hash=deadbeef" },
    });
    const result = await resolveIdentity(request, { ENVIRONMENT: "production" });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain("не настроена");
    }
  });
});
