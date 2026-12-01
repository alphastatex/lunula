import { describe, expect, it } from "vitest";
import {
  LOGIN_MAX_ATTEMPTS,
  LOGIN_WINDOW_SECONDS,
  evaluateThrottle,
} from "../../worker/src/lib/login-throttle.js";

const NOW = 1_800_000_000;

describe("evaluateThrottle", () => {
  it("разрешает попытки в пределах лимита", () => {
    for (let attempts = 1; attempts <= LOGIN_MAX_ATTEMPTS; attempts += 1) {
      expect(
        evaluateThrottle({ windowStart: NOW, attempts }, NOW).blocked,
      ).toBe(false);
    }
  });

  it("блокирует попытку сверх лимита и считает Retry-After", () => {
    const verdict = evaluateThrottle(
      { windowStart: NOW, attempts: LOGIN_MAX_ATTEMPTS + 1 },
      NOW + 60,
    );
    expect(verdict.blocked).toBe(true);
    expect(verdict.retryAfter).toBe(LOGIN_WINDOW_SECONDS - 60);
  });

  it("пустая строка не блокирует", () => {
    expect(evaluateThrottle(null, NOW)).toEqual({
      blocked: false,
      retryAfter: 0,
    });
  });
});
