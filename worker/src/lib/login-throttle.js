// LUNULA — порог rate limit админ-логина (чистые функции).
export const LOGIN_WINDOW_SECONDS = 15 * 60;
export const LOGIN_MAX_ATTEMPTS = 5;

/**
 * @param {{ windowStart?: number, attempts?: number }|null} row
 * @param {number} now
 * @returns {{ blocked: boolean, retryAfter: number }}
 */
export function evaluateThrottle(row, now) {
  const attempts = Number(row?.attempts || 0);
  const windowStart = Number(row?.windowStart || 0);
  if (attempts > LOGIN_MAX_ATTEMPTS) {
    return {
      blocked: true,
      retryAfter: Math.max(1, windowStart + LOGIN_WINDOW_SECONDS - now),
    };
  }
  return { blocked: false, retryAfter: 0 };
}
