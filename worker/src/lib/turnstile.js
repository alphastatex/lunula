// LUNULA — серверная проверка Cloudflare Turnstile.
// Без секрета проверка выключена (локальная разработка / демо).
const VERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/**
 * @param {string} token
 * @param {string} secret
 * @param {string} [remoteIp]
 * @param {typeof fetch} [fetcher]
 * @returns {Promise<{ ok:true, skipped?:boolean } | { ok:false, reason:string }>}
 */
export async function verifyTurnstile(token, secret, remoteIp, fetcher = fetch) {
  if (!secret) return { ok: true, skipped: true };
  if (!token) return { ok: false, reason: "missing-token" };

  const body = new URLSearchParams({ secret, response: token });
  if (remoteIp) body.set("remoteip", remoteIp);

  let payload = null;
  try {
    const response = await fetcher(VERIFY_URL, { method: "POST", body });
    payload = await response.json();
  } catch {
    return { ok: false, reason: "verify-request-failed" };
  }

  if (payload && payload.success === true) {
    return { ok: true, skipped: false };
  }
  const codes = Array.isArray(payload?.["error-codes"])
    ? payload["error-codes"].join(",")
    : "failed";
  return { ok: false, reason: codes };
}
