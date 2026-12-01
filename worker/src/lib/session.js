// LUNULA — HMAC-сессия админа: sessionId + подпись, в БД только SHA-256.
import {
  bytesToBase64Url,
  hmacSha256,
  randomToken,
  sha256Hex,
  timingSafeEqual,
} from "./crypto.js";

export const SESSION_TTL_SECONDS = 12 * 60 * 60;
const SESSION_CONTEXT = "lunula.admin.session.v1";

export function createSessionId() {
  return randomToken(32);
}

/**
 * @param {string} sessionId
 * @param {string} secret
 */
async function sign(sessionId, secret) {
  const mac = await hmacSha256(secret, `${SESSION_CONTEXT}.${sessionId}`);
  return bytesToBase64Url(mac);
}

/**
 * @param {string} sessionId
 * @param {string} secret
 */
export async function signSessionToken(sessionId, secret) {
  return `${sessionId}.${await sign(sessionId, secret)}`;
}

/**
 * @param {string|null|undefined} token
 * @param {string} secret
 * @returns {Promise<string|null>} sessionId или null
 */
export async function verifySessionToken(token, secret) {
  if (!token || !secret) return null;
  const parts = String(token).split(".");
  if (parts.length !== 2) return null;
  const [sessionId, signature] = parts;
  if (!sessionId || !signature) return null;
  const expected = await sign(sessionId, secret);
  return timingSafeEqual(signature, expected) ? sessionId : null;
}

/** @param {string} sessionId */
export async function hashSessionId(sessionId) {
  return sha256Hex(sessionId);
}
