// LUNULA — защита админских маршрутов: cookie-сессия, Origin, заголовки.
import { ApiError } from "./errors.js";
import {
  originAllowed,
  parseCookies,
  serializeCookie,
} from "./http.js";
import { hashSessionId, verifySessionToken } from "./session.js";
import { nowSeconds } from "./time.js";

export const ADMIN_COOKIE = "lunula_admin";
export const ADMIN_HINT_COOKIE = "lunula_admin_hint";

/**
 * @param {Record<string, any>} env
 * @returns {string}
 */
export function requireAdminSecret(env) {
  const secret = env.ADMIN_SESSION_SECRET;
  if (typeof secret !== "string" || secret.length < 32) {
    throw new ApiError("UNAVAILABLE", "Админ-доступ не настроен.");
  }
  return secret;
}

/**
 * @param {Request} request
 */
export function requireSameOrigin(request, env) {
  const origin = request.headers.get("Origin");
  const expected = new URL(request.url).origin;
  if (!origin || (origin !== expected && !originAllowed(origin, env))) {
    throw new ApiError("FORBIDDEN", "Недопустимый источник запроса.");
  }
}

/**
 * @param {Request} request
 * @param {string} token
 * @param {number} maxAge
 */
export function sessionCookie(request, token, maxAge) {
  const secure = new URL(request.url).protocol === "https:";
  return serializeCookie(ADMIN_COOKIE, token, {
    maxAge,
    path: "/api/admin",
    httpOnly: true,
    sameSite: secure ? "None" : "Strict",
    secure,
  });
}

/** @param {Request} request */
export function clearSessionCookie(request) {
  const secure = new URL(request.url).protocol === "https:";
  return serializeCookie(ADMIN_COOKIE, "", {
    maxAge: 0,
    path: "/api/admin",
    httpOnly: true,
    sameSite: secure ? "None" : "Strict",
    secure,
  });
}

/**
 * Не-секретная подсказка клиенту: пробовать ли /session.
 * @param {Request} request
 * @param {number} maxAge
 */
export function sessionHintCookie(request, maxAge) {
  const secure = new URL(request.url).protocol === "https:";
  return serializeCookie(ADMIN_HINT_COOKIE, "1", {
    maxAge,
    path: "/",
    sameSite: secure ? "None" : "Strict",
    secure,
  });
}

/** @param {Request} request */
export function clearSessionHintCookie(request) {
  const secure = new URL(request.url).protocol === "https:";
  return serializeCookie(ADMIN_HINT_COOKIE, "", {
    maxAge: 0,
    path: "/",
    sameSite: secure ? "None" : "Strict",
    secure,
  });
}

/**
 * @param {Request} request
 * @param {Record<string, any>} env
 * @returns {Promise<{ tokenHash: string, expiresAt: number, admin: { id: number, username: string } }>}
 */
export async function requireAdmin(request, env) {
  const secret = requireAdminSecret(env);
  const cookies = parseCookies(request.headers.get("Cookie") || "");
  const sessionId = await verifySessionToken(cookies[ADMIN_COOKIE], secret);
  if (!sessionId) {
    throw new ApiError("UNAUTHORIZED", "Сессия истекла. Войдите снова.");
  }

  const tokenHash = await hashSessionId(sessionId);
  const row = await env.DB.prepare(
    `SELECT s.expires_at AS expiresAt, u.id AS adminId, u.username
       FROM admin_sessions s
       JOIN admin_users u ON u.id = s.admin_id
      WHERE s.token_hash = ?`,
  )
    .bind(tokenHash)
    .first();

  if (!row || Number(row.expiresAt) <= nowSeconds()) {
    throw new ApiError("UNAUTHORIZED", "Сессия истекла. Войдите снова.");
  }

  return {
    tokenHash,
    expiresAt: Number(row.expiresAt),
    admin: { id: Number(row.adminId), username: row.username },
  };
}
