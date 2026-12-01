import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  timingSafeEqual,
  verifyInitData,
} from "../../worker/src/lib/initdata.js";

const BOT_TOKEN = "123456789:TEST-bot-token";

/**
 * Собирает подписанный initData по той же схеме, что и Telegram.
 * @param {Record<string,string>} fields
 * @param {string} [token]
 */
function signInitData(fields, token = BOT_TOKEN) {
  const dataCheckString = Object.keys(fields)
    .sort()
    .map((key) => `${key}=${fields[key]}`)
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(token).digest();
  const hash = createHmac("sha256", secret)
    .update(dataCheckString)
    .digest("hex");
  const params = new URLSearchParams(fields);
  params.set("hash", hash);
  return params.toString();
}

function baseFields(overrides = {}) {
  return {
    auth_date: String(Math.floor(Date.now() / 1000)),
    query_id: "AAExample",
    user: JSON.stringify({ id: 42, first_name: "Тест", username: "tester" }),
    ...overrides,
  };
}

describe("verifyInitData", () => {
  it("принимает корректную подпись и возвращает пользователя", async () => {
    const initData = signInitData(baseFields());
    const result = await verifyInitData(initData, BOT_TOKEN);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.user.id).toBe(42);
      expect(result.user.first_name).toBe("Тест");
    }
  });

  it("принимает initData с signature, включённым в подпись", async () => {
    const initData = signInitData(
      baseFields({ signature: "ed25519-signature" }),
    );
    const result = await verifyInitData(initData, BOT_TOKEN);
    expect(result.ok).toBe(true);
  });

  it("принимает initData с signature, исключённым из подписи", async () => {
    const fields = baseFields({ signature: "ed25519-signature" });
    const dataCheckString = Object.keys(fields)
      .filter((key) => key !== "signature")
      .sort()
      .map((key) => `${key}=${fields[key]}`)
      .join("\n");
    const secret = createHmac("sha256", "WebAppData")
      .update(BOT_TOKEN)
      .digest();
    const hash = createHmac("sha256", secret)
      .update(dataCheckString)
      .digest("hex");
    const params = new URLSearchParams(fields);
    params.set("hash", hash);

    const result = await verifyInitData(params.toString(), BOT_TOKEN);
    expect(result.ok).toBe(true);
  });

  it("отклоняет подменённые данные", async () => {
    const initData = signInitData(baseFields());
    const tampered = initData.replace("AAExample", "AAHacked");
    const result = await verifyInitData(tampered, BOT_TOKEN);
    expect(result).toEqual({ ok: false, reason: "hash-mismatch" });
  });

  it("отклоняет чужой токен", async () => {
    const initData = signInitData(baseFields());
    const result = await verifyInitData(initData, "999:other-token");
    expect(result.ok).toBe(false);
  });

  it("отклоняет устаревшую сессию", async () => {
    const old = String(Math.floor(Date.now() / 1000) - 60 * 60 * 48);
    const initData = signInitData(baseFields({ auth_date: old }));
    const result = await verifyInitData(initData, BOT_TOKEN);
    expect(result).toEqual({ ok: false, reason: "expired" });
  });

  it("без hash или токена — отказ", async () => {
    expect(await verifyInitData("user=%7B%7D", BOT_TOKEN)).toEqual({
      ok: false,
      reason: "no-hash",
    });
    expect(await verifyInitData(signInitData(baseFields()), "")).toEqual({
      ok: false,
      reason: "missing",
    });
  });
});

describe("timingSafeEqual", () => {
  it("сравнивает строки по значению", () => {
    expect(timingSafeEqual("abc", "abc")).toBe(true);
    expect(timingSafeEqual("abc", "abd")).toBe(false);
    expect(timingSafeEqual("abc", "ab")).toBe(false);
  });
});
