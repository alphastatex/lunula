// LUNULA — PBKDF2-SHA256 для пароля админа.
import {
  base64UrlToBytes,
  bytesToBase64Url,
  randomBytes,
  timingSafeEqual,
} from "./crypto.js";

// Cloudflare Workers WebCrypto ограничивает PBKDF2 100 000 итерациями.
export const PASSWORD_ITERATIONS = 100000;
const KEY_LENGTH_BITS = 256;
const SALT_BYTES = 16;
const encoder = new TextEncoder();

/**
 * @param {string} password
 * @param {string} salt
 * @param {number} iterations
 * @returns {Promise<Uint8Array>}
 */
async function derive(password, salt, iterations) {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: base64UrlToBytes(salt),
      iterations,
      hash: "SHA-256",
    },
    keyMaterial,
    KEY_LENGTH_BITS,
  );
  return new Uint8Array(bits);
}

/**
 * @param {string} password
 * @param {{ salt?: string, iterations?: number }} [options]
 * @returns {Promise<{ hash: string, salt: string, iterations: number }>}
 */
export async function hashPassword(password, options = {}) {
  const salt = options.salt || bytesToBase64Url(randomBytes(SALT_BYTES));
  const iterations = options.iterations || PASSWORD_ITERATIONS;
  const derived = await derive(password, salt, iterations);
  return { hash: bytesToBase64Url(derived), salt, iterations };
}

/**
 * @param {string} password
 * @param {{ hash?: string, salt?: string, iterations?: number }|null} credential
 * @returns {Promise<boolean>}
 */
export async function verifyPassword(password, credential) {
  if (!credential?.hash || !credential?.salt) return false;
  const iterations = Number(credential.iterations) || PASSWORD_ITERATIONS;
  const derived = await derive(password, credential.salt, iterations);
  return timingSafeEqual(bytesToBase64Url(derived), credential.hash);
}
