// LUNULA — кто пришёл: проверенный Telegram-пользователь или dev-режим.
import { verifyInitData } from "./initdata.js";

/**
 * @typedef {{ id:number|string, firstName?:string, lastName?:string, username?:string }} TelegramUser
 */

/**
 * @param {Request} request
 * @param {Record<string, any>} env
 * @returns {Promise<
 *   | { ok: true, source: "telegram"|"dev", user: TelegramUser|null }
 *   | { ok: false, message: string }
 * >}
 */
export async function resolveIdentity(request, env) {
  const initData = request.headers.get("X-Telegram-Init-Data") || "";
  const botToken = env.BOT_TOKEN || "";

  if (initData) {
    if (!botToken) {
      return { ok: false, message: "Проверка Telegram не настроена." };
    }
    const result = await verifyInitData(initData, botToken);
    if (!result.ok) {
      return { ok: false, message: "Не удалось подтвердить Telegram-сессию." };
    }
    return { ok: true, source: "telegram", user: result.user };
  }

  // Локальная разработка: без initData. Требуем явный флаг из .dev.vars
  // (в wrangler.toml его нет), поэтому в прод-деплое bypass недоступен.
  const host = new URL(request.url).hostname;
  const isLocalHost = host === "localhost" || host === "127.0.0.1";
  const devAllowed =
    env.ENVIRONMENT === "development" && env.ALLOW_DEV_BOOKING === "true";
  if (devAllowed && isLocalHost) {
    return { ok: true, source: "dev", user: null };
  }

  return { ok: false, message: "Откройте запись внутри Telegram." };
}
