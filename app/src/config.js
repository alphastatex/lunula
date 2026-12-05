import { randomBytes } from "node:crypto";

export function loadConfig(env = process.env) {
  const allowedUserIds = (env.ALLOWED_USER_IDS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const publicOrigins = (env.PUBLIC_ORIGINS || "")
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  return {
    port: Number(env.PORT || 8080),
    telegramBaseUrl: (env.TELEGRAM_API_BASE || "").trim().replace(/\/+$/, ""),
    telegramProject: (env.TELEGRAM_RELAY_PROJECT || "").trim(),
    telegramRelaySecret: env.TELEGRAM_RELAY_SECRET || "",
    telegramBotToken: env.TELEGRAM_BOT_TOKEN || "",
    telegramChatId: env.TELEGRAM_CHAT_ID || "",
    miniAppUrl: (env.MINI_APP_URL || "").trim(),
    webhookSecret: env.TELEGRAM_WEBHOOK_SECRET || "",
    allowedUserIds,
    adminToken: env.ADMIN_TOKEN || "",
    adminLogin: env.ADMIN_LOGIN || "",
    adminPasswordHash: env.ADMIN_PASSWORD_HASH || "",
    sessionSecret: env.SESSION_SECRET || randomBytes(32).toString("hex"),
    cookieSecure: env.COOKIE_SECURE === "true",
    webBooking: env.WEB_BOOKING === "true",
    publicOrigins,
    repository: env.REPOSITORY || "memory",
    ydbEndpoint: env.YDB_ENDPOINT || "",
    ydbDatabase: env.YDB_DATABASE || "",
    remindersIntervalMs: Number(env.REMINDERS_INTERVAL_MS || 0),
  };
}
