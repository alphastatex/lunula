// LUNULA — бутстрап админа: PBKDF2-хеш и SQL для wrangler d1 execute.
// Пароль читается только из env ADMIN_PASSWORD и не печатается.
import { webcrypto } from "node:crypto";
import { hashPassword } from "../worker/src/lib/password.js";

if (!globalThis.crypto) globalThis.crypto = webcrypto;

const username = (process.argv[2] || "owner").trim();
const password = process.env.ADMIN_PASSWORD || "";
const iterations = Number(process.env.ADMIN_ITERATIONS) || undefined;

if (!/^[A-Za-z0-9._-]{2,64}$/.test(username)) {
  console.error("admin:hash: username — 2–64 символа [A-Za-z0-9._-].");
  process.exit(1);
}
if (password.length < 10) {
  console.error("admin:hash: задайте ADMIN_PASSWORD (минимум 10 символов).");
  process.exit(1);
}

const { hash, salt, iterations: used } = await hashPassword(password, {
  ...(iterations ? { iterations } : {}),
});
const escaped = username.replace(/'/g, "''");

const sql = [
  "-- LUNULA admin upsert; пароль получен из ADMIN_PASSWORD, в файл не попал.",
  "INSERT INTO admin_users (username, password_hash, salt, iterations, created_at)",
  `VALUES ('${escaped}', '${hash}', '${salt}', ${used}, CAST(strftime('%s','now') AS INTEGER))`,
  "ON CONFLICT(username) DO UPDATE SET",
  "  password_hash = excluded.password_hash,",
  "  salt = excluded.salt,",
  "  iterations = excluded.iterations;",
].join("\n");

console.log(sql);
console.log("");
console.log("Примените локально:");
console.log('  wrangler d1 execute lunula --local --command="<SQL выше>"');
console.log("Или удалённо:");
console.log('  wrangler d1 execute lunula --remote --command="<SQL выше>"');
