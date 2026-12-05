// Сборка статического лендинга LUNULA в dist/ (GitHub Pages, без бандлера).
// Копирует исходники, шрифты, self-host Three.js и генерирует config.js.

import { access, cp, mkdir, rm, writeFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const src = path.join(root, "landing");
const out = path.join(root, "dist");

const DEFAULT_API_BASE =
  "https://bbaeql16vgr6ak8jak7k.containers.yandexcloud.net/api";

const apiBase = (process.env.LUNULA_API_BASE || DEFAULT_API_BASE).replace(
  /\/+$/,
  "",
);
const webBooking = process.env.LUNULA_WEB_BOOKING !== "false";

async function main() {
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });

  await cp(path.join(src, "index.html"), path.join(out, "index.html"));
  await cp(path.join(src, "css"), path.join(out, "css"), { recursive: true });
  await cp(path.join(src, "js"), path.join(out, "js"), { recursive: true });
  await cp(path.join(src, "img"), path.join(out, "img"), { recursive: true });

  await cp(
    path.join(root, "app", "src", "public", "assets", "fonts"),
    path.join(out, "assets", "fonts"),
    { recursive: true },
  );
  await cp(
    path.join(root, "app", "src", "public", "assets", "tokens.css"),
    path.join(out, "assets", "tokens.css"),
  );

  const threeSource = path.join(
    src,
    "node_modules",
    "three",
    "build",
    "three.module.js",
  );
  try {
    await access(threeSource);
  } catch {
    throw new Error(
      "three не установлен. Выполни: cd landing; npm install",
    );
  }
  await mkdir(path.join(out, "vendor"), { recursive: true });
  await cp(threeSource, path.join(out, "vendor", "three.module.js"));

  const config = `window.LUNULA_CONFIG = ${JSON.stringify(
    { apiBase, webBooking },
    null,
    2,
  )};\n`;
  await writeFile(path.join(out, "js", "config.js"), config, "utf8");

  await writeFile(path.join(out, ".nojekyll"), "", "utf8");

  const files = await listFiles(out);
  console.log(`landing → dist: ${files.length} файлов`);
  for (const file of files) {
    console.log(`  ${path.relative(out, file).replaceAll("\\", "/")}`);
  }
  console.log(`API base: ${apiBase}`);
}

async function listFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFiles(full)));
    } else {
      files.push(full);
    }
  }
  return files;
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
