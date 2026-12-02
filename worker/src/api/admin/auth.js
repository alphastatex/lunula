// LUNULA — вход/выход/сессия админа.
import {
  ADMIN_COOKIE,
  clearSessionCookie,
  clearSessionHintCookie,
  requireAdmin,
  requireAdminSecret,
  requireSameOrigin,
  sessionCookie,
  sessionHintCookie,
} from "../../lib/admin-guard.js";
import { sha256Hex } from "../../lib/crypto.js";
import { ApiError } from "../../lib/errors.js";
import { parseCookies, readJson, requireString } from "../../lib/http.js";
import {
  LOGIN_WINDOW_SECONDS,
  evaluateThrottle,
} from "../../lib/login-throttle.js";
import { PASSWORD_ITERATIONS, verifyPassword } from "../../lib/password.js";
import {
  SESSION_TTL_SECONDS,
  createSessionId,
  hashSessionId,
  signSessionToken,
  verifySessionToken,
} from "../../lib/session.js";
import { nowSeconds } from "../../lib/time.js";

// Фиктивные креды: при неизвестном логине тратим столько же времени, сколько на реальный.
const DUMMY_CREDENTIAL = {
  hash: "A".repeat(43),
  salt: "A".repeat(22),
  iterations: PASSWORD_ITERATIONS,
};

/**
 * @param {Record<string, any>} env
 * @param {string} key
 * @param {number} now
 */
async function bumpThrottle(env, key, now) {
  const cutoff = now - LOGIN_WINDOW_SECONDS;
  return env.DB.prepare(
    `INSERT INTO admin_login_throttle (key, window_start, attempts, blocked_until)
     VALUES (?, ?, 1, NULL)
     ON CONFLICT(key) DO UPDATE SET
       attempts = CASE WHEN admin_login_throttle.window_start <= ? THEN 1
                       ELSE admin_login_throttle.attempts + 1 END,
       window_start = CASE WHEN admin_login_throttle.window_start <= ? THEN ?
                           ELSE admin_login_throttle.window_start END
     RETURNING window_start AS windowStart, attempts`,
  )
    .bind(key, now, cutoff, cutoff, now)
    .first();
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function requirePassword(value) {
  if (typeof value !== "string" || value.length === 0) {
    throw new ApiError("VALIDATION", "Поле «password» обязательно.");
  }
  if (value.length > 200) {
    throw new ApiError("VALIDATION", "Поле «password» слишком длинное.");
  }
  return value;
}

/**
 * @param {Record<string, any>} env
 * @param {Request} request
 */
export async function login(env, request) {
  requireSameOrigin(request, env);
  const secret = requireAdminSecret(env);

  const body = await readJson(request);
  const username = requireString(body?.username, "username").slice(0, 64);
  const password = requirePassword(body?.password);

  const now = nowSeconds();
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  const throttleKey = await sha256Hex(`login:${ip}`);
  const throttle = await bumpThrottle(env, throttleKey, now);
  const verdict = evaluateThrottle(throttle, now);
  if (verdict.blocked) {
    const minutes = Math.max(1, Math.ceil(verdict.retryAfter / 60));
    throw new ApiError(
      "RATE_LIMITED",
      `Слишком много попыток. Повторите через ${minutes} мин.`,
      undefined,
      { "retry-after": String(verdict.retryAfter) },
    );
  }

  const admin = await env.DB.prepare(
    `SELECT id, username, password_hash AS passwordHash, salt, iterations
       FROM admin_users
      WHERE username = ?`,
  )
    .bind(username)
    .first();

  const credential = admin
    ? {
        hash: admin.passwordHash,
        salt: admin.salt,
        iterations: Number(admin.iterations),
      }
    : DUMMY_CREDENTIAL;
  const valid = await verifyPassword(password, credential);

  if (!admin || !valid) {
    throw new ApiError("UNAUTHORIZED", "Неверный логин или пароль.");
  }

  const sessionId = createSessionId();
  const token = await signSessionToken(sessionId, secret);
  const tokenHash = await hashSessionId(sessionId);
  const expiresAt = now + SESSION_TTL_SECONDS;

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO admin_sessions (admin_id, token_hash, expires_at, created_at)
       VALUES (?, ?, ?, ?)`,
    ).bind(admin.id, tokenHash, expiresAt, now),
    env.DB.prepare("DELETE FROM admin_login_throttle WHERE key = ?").bind(
      throttleKey,
    ),
    env.DB.prepare("DELETE FROM admin_sessions WHERE expires_at <= ?").bind(now),
  ]);

  return {
    body: { admin: { username: admin.username }, expiresAt },
    cookies: [
      sessionCookie(request, token, SESSION_TTL_SECONDS),
      sessionHintCookie(request, SESSION_TTL_SECONDS),
    ],
  };
}

/**
 * @param {Record<string, any>} env
 * @param {Request} request
 */
export async function logout(env, request) {
  requireSameOrigin(request, env);

  const secret = env.ADMIN_SESSION_SECRET;
  if (typeof secret === "string" && secret.length >= 32) {
    const cookies = parseCookies(request.headers.get("Cookie") || "");
    const sessionId = await verifySessionToken(cookies[ADMIN_COOKIE], secret);
    if (sessionId) {
      const tokenHash = await hashSessionId(sessionId);
      await env.DB.prepare("DELETE FROM admin_sessions WHERE token_hash = ?")
        .bind(tokenHash)
        .run();
    }
  }

  return {
    body: { ok: true },
    cookies: [clearSessionCookie(request), clearSessionHintCookie(request)],
  };
}

/**
 * @param {Record<string, any>} env
 * @param {Request} request
 */
export async function getSession(env, request) {
  const session = await requireAdmin(request, env);
  return { body: { admin: session.admin, expiresAt: session.expiresAt } };
}
