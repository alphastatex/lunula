import { describe, expect, it } from "vitest";
import { verifyTurnstile } from "../../worker/src/lib/turnstile.js";

function fakeFetch(payload) {
  return async () => ({ json: async () => payload });
}

describe("verifyTurnstile", () => {
  it("без секрета проверка выключена", async () => {
    expect(await verifyTurnstile("", "")).toEqual({ ok: true, skipped: true });
  });

  it("с секретом и без токена — отказ", async () => {
    expect(await verifyTurnstile("", "secret")).toEqual({
      ok: false,
      reason: "missing-token",
    });
  });

  it("принимает успешный ответ Cloudflare", async () => {
    const fetcher = fakeFetch({ success: true });
    expect(await verifyTurnstile("token", "secret", "1.2.3.4", fetcher)).toEqual(
      { ok: true, skipped: false },
    );
  });

  it("пробрасывает error-codes при отказе", async () => {
    const fetcher = fakeFetch({ success: false, "error-codes": ["invalid-input"] });
    expect(await verifyTurnstile("token", "secret", undefined, fetcher)).toEqual({
      ok: false,
      reason: "invalid-input",
    });
  });

  it("сетевой сбой — отказ", async () => {
    const fetcher = async () => {
      throw new Error("network");
    };
    expect(await verifyTurnstile("token", "secret", undefined, fetcher)).toEqual({
      ok: false,
      reason: "verify-request-failed",
    });
  });
});
