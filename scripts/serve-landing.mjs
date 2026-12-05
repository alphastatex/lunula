// Мини-сервер для локальной проверки dist/ (без зависимостей).
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(path.resolve(here, ".."), "dist");
const port = Number(process.env.PORT || 4173);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

async function resolveFile(urlPath) {
  const clean = decodeURIComponent(urlPath.split("?")[0]);
  const relative = clean === "/" ? "index.html" : clean.replace(/^\/+/, "");
  let full = path.resolve(root, relative);
  if (!full.startsWith(root)) return null;

  try {
    const info = await stat(full);
    if (info.isDirectory()) full = path.join(full, "index.html");
  } catch {
    return null;
  }

  try {
    const data = await readFile(full);
    return { data, type: MIME[path.extname(full)] || "application/octet-stream" };
  } catch {
    return null;
  }
}

createServer(async (req, res) => {
  const file = await resolveFile(req.url || "/");
  if (!file) {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("404");
    return;
  }
  res.writeHead(200, {
    "content-type": file.type,
    "cache-control": "no-cache",
  });
  res.end(file.data);
}).listen(port, "127.0.0.1", () => {
  console.log(`landing preview: http://127.0.0.1:${port}/`);
});
