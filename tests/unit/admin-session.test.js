import { describe, expect, it } from "vitest";
import {
  SESSION_TTL_SECONDS,
  createSessionId,
  hashSessionId,
  signSessionToken,
  verifySessionToken,
} from "../../worker/src/lib/session.js";

const SECRET = "test-admin-session-secret-0123456789";

describe("HMAC admin session", () => {
  it("подписывает и проверяет токен", async () => {
    const sessionId = createSessionId();
    const token = await signSessionToken(sessionId, SECRET);
    expect(token).toContain(".");
    expect(await verifySessionToken(token, SECRET)).toBe(sessionId);
  });

  it("отклоняет подменённый sessionId и подпись", async () => {
    const sessionId = createSessionId();
    const token = await signSessionToken(sessionId, SECRET);
    const [id, signature] = token.split(".");
    const foreign = await signSessionToken(createSessionId(), SECRET);
    const foreignSignature = foreign.split(".")[1];

    expect(await verifySessionToken(`${id}.${foreignSignature}`, SECRET)).toBe(
      null,
    );
    expect(await verifySessionToken(`${signature}.${id}`, SECRET)).toBe(null);
    expect(await verifySessionToken(`${id}.${signature}x`, SECRET)).toBe(null);
  });

  it("отклоняет чужой секрет и мусор", async () => {
    const token = await signSessionToken(createSessionId(), SECRET);
    expect(await verifySessionToken(token, "another-secret-0123456789abcdef")).toBe(
      null,
    );
    expect(await verifySessionToken("", SECRET)).toBe(null);
    expect(await verifySessionToken("no-dot", SECRET)).toBe(null);
    expect(await verifySessionToken("a.b.c", SECRET)).toBe(null);
  });

  it("хранит в БД только детерминированный хэш sessionId", async () => {
    const sessionId = createSessionId();
    const first = await hashSessionId(sessionId);
    const second = await hashSessionId(sessionId);
    expect(first).toBe(second);
    expect(first).not.toBe(sessionId);
    expect(first).toMatch(/^[0-9a-f]{64}$/);
  });

  it("TTL сессии — 12 часов", () => {
    expect(SESSION_TTL_SECONDS).toBe(12 * 60 * 60);
  });
});
