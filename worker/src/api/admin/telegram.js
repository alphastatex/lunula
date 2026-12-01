// LUNULA — настройка Telegram-вебхука через Worker.
// Bot API недоступен из РФ напрямую, поэтому setWebhook/getWebhookInfo
// вызывает Worker (Cloudflare), а не локальная машина.
import { ApiError } from "../../lib/errors.js";
import { tgCall } from "../../lib/telegram.js";

const WEBHOOK_PATH = "/api/telegram/webhook";

/**
 * @param {any} result
 */
function webhookView(result) {
  return {
    url: typeof result?.url === "string" ? result.url : "",
    pendingUpdateCount: Number(result?.pending_update_count || 0),
    allowedUpdates: Array.isArray(result?.allowed_updates)
      ? result.allowed_updates
      : [],
    lastErrorDate: result?.last_error_date || null,
    lastErrorMessage: result?.last_error_message || null,
  };
}

/**
 * @param {Record<string, any>} env
 * @param {typeof fetch} [fetcher]
 */
export async function getTelegramWebhook(env, fetcher = fetch) {
  const response = await tgCall(env, "getWebhookInfo", {}, fetcher);
  if (response.skipped) {
    throw new ApiError("UNAVAILABLE", "Telegram-бот не настроен.");
  }
  if (!response.ok) {
    throw new ApiError("UNAVAILABLE", "Telegram недоступен. Попробуйте позже.");
  }
  return { body: { webhook: webhookView(response.data?.result) } };
}

/**
 * @param {Record<string, any>} env
 * @param {Request} request
 * @param {typeof fetch} [fetcher]
 */
export async function setTelegramWebhook(env, request, fetcher = fetch) {
  if (!env.TELEGRAM_WEBHOOK_SECRET) {
    throw new ApiError("UNAVAILABLE", "Секрет вебхука не задан.");
  }

  const url = new URL(request.url);
  const isLocal = ["127.0.0.1", "localhost"].includes(url.hostname);
  if (!isLocal && url.protocol !== "https:") {
    throw new ApiError("VALIDATION", "Вебхук Telegram требует HTTPS.");
  }

  const setResponse = await tgCall(
    env,
    "setWebhook",
    {
      url: `${url.origin}${WEBHOOK_PATH}`,
      secret_token: env.TELEGRAM_WEBHOOK_SECRET,
      allowed_updates: ["message", "callback_query"],
    },
    fetcher,
  );
  if (setResponse.skipped) {
    throw new ApiError("UNAVAILABLE", "Telegram-бот не настроен.");
  }
  if (!setResponse.ok) {
    throw new ApiError(
      "UNAVAILABLE",
      "Telegram отклонил setWebhook. Проверьте BOT_TOKEN.",
    );
  }

  const infoResponse = await tgCall(env, "getWebhookInfo", {}, fetcher);
  return { body: { ok: true, webhook: webhookView(infoResponse.data?.result) } };
}
