// LUNULA — Web Crypto: base64url, случайные байты, SHA-256, HMAC, constant-time.

const encoder = new TextEncoder();

/** @param {Uint8Array} bytes */
export function bytesToBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** @param {string} value @returns {Uint8Array} */
export function base64UrlToBytes(value) {
  const normalized = String(value).replace(/-/g, "+").replace(/_/g, "/");
  const remainder = normalized.length % 4;
  const padded = remainder ? `${normalized}${"=".repeat(4 - remainder)}` : normalized;
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** @param {number} length @returns {Uint8Array} */
export function randomBytes(length) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

/** @param {number} [length] */
export function randomToken(length = 32) {
  return bytesToBase64Url(randomBytes(length));
}

/**
 * Сравнение строк без утечки по времени.
 * @param {string} a @param {string} b
 */
export function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/** @param {Uint8Array} bytes */
export function toHex(bytes) {
  let hex = "";
  for (const byte of bytes) hex += byte.toString(16).padStart(2, "0");
  return hex;
}

/**
 * @param {string|Uint8Array} value
 * @returns {Promise<string>}
 */
export async function sha256Hex(value) {
  const data = typeof value === "string" ? encoder.encode(value) : value;
  const digest = await crypto.subtle.digest("SHA-256", data);
  return toHex(new Uint8Array(digest));
}

/**
 * @param {string|Uint8Array} key
 * @param {string|Uint8Array} message
 * @returns {Promise<Uint8Array>}
 */
export async function hmacSha256(key, message) {
  const keyBytes = typeof key === "string" ? encoder.encode(key) : key;
  const messageBytes =
    typeof message === "string" ? encoder.encode(message) : message;
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", cryptoKey, messageBytes);
  return new Uint8Array(signature);
}
