// LUNULA — pre-deploy guard: не пускать placeholder D1 database_id в прод.
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const toml = await readFile(join(root, "wrangler.toml"), "utf8");

if (/REPLACE_WITH_D1_DATABASE_ID/.test(toml)) {
  console.error(
    "deploy: database_id в wrangler.toml — заглушка. " +
      "Выполните `wrangler d1 create lunula` и впишите реальный ID.",
  );
  process.exit(1);
}

console.log("deploy: wrangler.toml готов к деплою.");
