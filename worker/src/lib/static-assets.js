// LUNULA — ключи и заголовки статики, которую Worker отдаёт из KV.
// Workers Assets не используем: слой отдавал часть файлов с таймаутом.

const CONTENT_TYPES = {
  html: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  json: "application/json; charset=utf-8",
  svg: "image/svg+xml",
  ico: "image/x-icon",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  avif: "image/avif",
  woff2: "font/woff2",
  woff: "font/woff",
  txt: "text/plain; charset=utf-8",
};

/**
 * Кандидаты ключей KV для пути запроса.
 * `/` -> index.html, `/admin` -> admin.html, `/css/base.css` -> как есть.
 * @param {string} pathname
 * @returns {string[]}
 */
export function staticCandidates(pathname) {
  let path = pathname;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    return [];
  }

  if (path === "/" || path === "") return ["index.html"];

  const key = path.replace(/^\/+/, "");
  const segments = key.split("/");
  if (
    !key ||
    segments.some(
      (segment) => segment === "" || segment === "." || segment === "..",
    )
  ) {
    return [];
  }

  if (/\.[a-z0-9]+$/i.test(key)) return [key];
  return [`${key}.html`];
}

/**
 * @param {string} key
 * @returns {string}
 */
export function staticContentType(key) {
  const match = /\.([a-z0-9]+)$/i.exec(key);
  return CONTENT_TYPES[match ? match[1].toLowerCase() : ""] ||
    "application/octet-stream";
}

/**
 * HTML обновляется чаще статики, шрифты и стили можно кешировать дольше.
 * @param {string} key
 * @returns {string}
 */
export function staticCacheControl(key) {
  return key.endsWith(".html")
    ? "public, max-age=60, must-revalidate"
    : "public, max-age=3600";
}
