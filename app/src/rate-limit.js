const WINDOW_MS = 60 * 1000;
const MAX_PER_WINDOW = 5;

export function createRateLimiter({ windowMs = WINDOW_MS, max = MAX_PER_WINDOW } = {}) {
  const hits = new Map();

  return function allow(key) {
    const now = Date.now();
    const list = (hits.get(key) || []).filter((ts) => now - ts < windowMs);
    if (list.length >= max) {
      hits.set(key, list);
      return false;
    }
    list.push(now);
    hits.set(key, list);
    return true;
  };
}
