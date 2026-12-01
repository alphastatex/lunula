// LUNULA — проверка Telegram WebApp initData (HMAC-SHA256).
// Схема: secret = HMAC("WebAppData", bot_token);
//        hash   = HMAC(secret, data_check_string) в hex.

const encoder = new TextEncoder();
const MAX_AGE_SECONDS = 24 * 60 * 60;

/** @param {ArrayBuffer|Uint8Array} buffer */
function toHex(buffer) {
  const bytes =
    buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let hex = "";
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, "0");
  }
  return hex;
}

/**
 * @param {Uint8Array} keyBytes
 * @param {Uint8Array} messageBytes
 * @returns {Promise<Uint8Array>}
 */
async function hmacSha256(keyBytes, messageBytes) {
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, messageBytes);
  return new Uint8Array(signature);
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

/**
 * @param {string} initData
 * @param {string} botToken
 * @param {{ maxAgeSeconds?: number }} [options]
 * @returns {Promise<
 *   | { ok: true, user: any, authDate: number|null }
 *   | { ok: false, reason: string }
 * >}
 */
export async function verifyInitData(initData, botToken, options = {}) {
  if (!initData || !botToken) return { ok: false, reason: "missing" };

  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return { ok: false, reason: "no-hash" };

  params.delete("hash");

  /** @param {boolean} includeSignature */
  function buildCheckString(includeSignature) {
    return [...params.entries()]
      .filter(([key]) => includeSignature || key !== "signature")
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, value]) => `${key}=${value}`)
      .join("\n");
  }

  const secret = await hmacSha256(
    encoder.encode("WebAppData"),
    encoder.encode(botToken),
  );

  // Telegram присылает signature в новых клиентах; часть версий считает
  // hash с ним, часть — без. Принимаем оба варианта: поле нигде не используется.
  const variants = params.has("signature") ? [true, false] : [true];
  let matched = false;
  for (const includeSignature of variants) {
    const computed = toHex(
      await hmacSha256(
        secret,
        encoder.encode(buildCheckString(includeSignature)),
      ),
    );
    if (timingSafeEqual(computed, hash.toLowerCase())) {
      matched = true;
      break;
    }
  }
  if (!matched) {
    return { ok: false, reason: "hash-mismatch" };
  }

  const authDate = Number(params.get("auth_date")) || null;
  const maxAge = options.maxAgeSeconds ?? MAX_AGE_SECONDS;
  if (authDate && Math.floor(Date.now() / 1000) - authDate > maxAge) {
    return { ok: false, reason: "expired" };
  }

  /** @type {any} */
  let user = null;
  const rawUser = params.get("user");
  if (rawUser) {
    try {
      user = JSON.parse(rawUser);
    } catch {
      user = null;
    }
  }

  return { ok: true, user, authDate };
}
