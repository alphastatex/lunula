// LUNULA — заливка статики web/ в приватный KV namespace STATIC_KV.
// Worker отдаёт эти файлы на своём домене (см. worker/src/index.js).
// Требует авторизованный wrangler. Значения пишутся в base64.

import { readdir, readFile, mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const webDir = join(root, "web");
const tmpDir = join(root, ".wrangler");
const tmpFile = join(tmpDir, "static-bulk.json");

async function listFiles(dir, base = dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFiles(full, base)));
    } else {
      files.push(relative(base, full).split("\\").join("/"));
    }
  }
  return files;
}

async function main() {
  const files = await listFiles(webDir);
  const pairs = [];
  for (const key of files) {
    const bytes = await readFile(join(webDir, key));
    pairs.push({ key, value: bytes.toString("base64"), base64: true });
  }

  await mkdir(tmpDir, { recursive: true });
  await writeFile(tmpFile, JSON.stringify(pairs), "utf8");
  console.log(`upload-static: ${pairs.length} files -> STATIC_KV`);

  const result = spawnSync(
    "npx",
    [
      "wrangler",
      "kv",
      "bulk",
      "put",
      tmpFile,
      "--binding=STATIC_KV",
      "--remote",
    ],
    { cwd: root, stdio: "inherit", shell: true },
  );

  await rm(tmpFile, { force: true });

  if (result.status !== 0) {
    console.error("upload-static: заливка не удалась.");
    process.exitCode = result.status || 1;
    return;
  }
  console.log("upload-static: готово.");
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
