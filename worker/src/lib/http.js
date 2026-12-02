// LUNULA — HTTP-хелперы: JSON, CORS, чтение и валидация входа.
import { ApiError } from "./errors.js";

/**
 * @param {unknown} data
 * @param {{ status?: number, headers?: Record<string,string> }} [options]
 */
export function json(data, options = {}) {
  return new Response(JSON.stringify(data), {
    status: options.status ?? 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...(options.headers || {}),
    },
  });
}

/** @param {string} origin @param {Record<string,string|undefined>} env */
export function originAllowed(origin, env) {
  const allow = String(env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return allow.includes(origin);
}

/**
 * @param {Request} request
 * @param {Record<string,string|undefined>} env
 */
export function corsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "";
  /** @type {Record<string,string>} */
  const headers = { Vary: "Origin" };
  if (origin && originAllowed(origin, env)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Credentials"] = "true";
  }
  return headers;
}

/**
 * @param {Response} response
 * @param {Request} request
 * @param {Record<string,string|undefined>} env
 */
export function withCors(response, request, env) {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(corsHeaders(request, env))) {
    headers.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/**
 * @param {Request} request
 * @param {Record<string,string|undefined>} env
 */
export function handlePreflight(request, env) {
  const headers = new Headers(corsHeaders(request, env));
  headers.set("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS");
  headers.set(
    "Access-Control-Allow-Headers",
    "content-type,x-telegram-init-data,x-idempotency-key,x-turnstile-token",
  );
  headers.set("Access-Control-Max-Age", "86400");
  return new Response(null, { status: 204, headers });
}

/** @param {Request} request */
export async function readJson(request) {
  try {
    return await request.json();
  } catch {
    throw new ApiError("VALIDATION", "Некорректный JSON в запросе.");
  }
}

/**
 * @param {unknown} value
 * @param {string} field
 */
export function requireString(value, field) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new ApiError("VALIDATION", `Поле «${field}» обязательно.`);
  }
  return value.trim();
}

/**
 * @param {unknown} value
 * @param {string} field
 */
export function requireSlug(value, field) {
  const slug = requireString(value, field);
  if (!/^[a-z0-9-]{1,64}$/.test(slug)) {
    throw new ApiError("VALIDATION", `Поле «${field}» имеет неверный формат.`);
  }
  return slug;
}

/**
 * @param {unknown} value
 * @param {string} field
 */
export function requireInt(value, field) {
  const num = typeof value === "string" ? Number(value) : value;
  if (typeof num !== "number" || !Number.isInteger(num)) {
    throw new ApiError("VALIDATION", `Поле «${field}» должно быть целым числом.`);
  }
  return num;
}

/**
 * @param {string | null} value
 * @param {number} maxLength
 */
export function optionalText(value, maxLength) {
  if (value == null) return null;
  const text = String(value).trim();
  if (!text) return null;
  return text.slice(0, maxLength);
}

/** @param {string} header */
export function parseCookies(header) {
  /** @type {Record<string,string>} */
  const cookies = {};
  for (const part of String(header || "").split(";")) {
    const index = part.indexOf("=");
    if (index < 1) continue;
    const name = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (name) cookies[name] = value;
  }
  return cookies;
}

/**
 * @param {string} name
 * @param {string} value
 * @param {{ maxAge?: number, path?: string, httpOnly?: boolean, sameSite?: "Strict"|"Lax"|"None", secure?: boolean }} [options]
 */
export function serializeCookie(name, value, options = {}) {
  /** @type {string[]} */
  const parts = [`${name}=${value}`];
  if (options.maxAge != null) parts.push(`Max-Age=${Math.floor(options.maxAge)}`);
  if (options.path) parts.push(`Path=${options.path}`);
  if (options.httpOnly) parts.push("HttpOnly");
  if (options.sameSite) parts.push(`SameSite=${options.sameSite}`);
  if (options.secure) parts.push("Secure");
  return parts.join("; ");
}

export const ADMIN_SECURITY_HEADERS = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "no-referrer",
};

/**
 * @param {unknown} data
 * @param {{ status?: number, headers?: Record<string,string>, cookies?: string[] }} [options]
 */
export function adminJson(data, options = {}) {
  const headers = new Headers({
    "content-type": "application/json; charset=utf-8",
    ...ADMIN_SECURITY_HEADERS,
    ...(options.headers || {}),
  });
  for (const cookie of options.cookies || []) {
    headers.append("set-cookie", cookie);
  }
  return new Response(JSON.stringify(data), {
    status: options.status ?? 200,
    headers,
  });
}

/** @param {Response} response */
export function withAdminHeaders(response) {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(ADMIN_SECURITY_HEADERS)) {
    headers.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
