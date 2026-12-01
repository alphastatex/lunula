// LUNULA — публичная конфигурация.
// При сборке scripts/build.mjs перезаписывает этот файл в dist/.
// Worker отдаёт web/ как есть, поэтому API по умолчанию same-origin:
// Mini App и админка работают с домена Worker без отдельной сборки.
const isLocal = ["127.0.0.1", "localhost"].includes(
  globalThis.location?.hostname,
);

export const API_BASE =
  globalThis.__LUNULA_API_BASE__ ||
  (isLocal
    ? "http://127.0.0.1:8787/api"
    : `${globalThis.location.origin}/api`);

export const TURNSTILE_SITE_KEY =
  globalThis.__LUNULA_TURNSTILE_SITE_KEY__ || "";
