// LUNULA — тонкая обёртка Telegram Bot API (без SDK, без parse_mode).
const API_BASE = "https://api.telegram.org";

/**
 * @param {Record<string, any>} env
 * @param {string} method
 * @param {Record<string, any>} payload
 * @param {typeof fetch} [fetcher]
 */
export async function tgCall(env, method, payload, fetcher = fetch) {
  if (!env.BOT_TOKEN) return { ok: false, skipped: true, data: null };
  try {
    const response = await fetcher(
      `${API_BASE}/bot${env.BOT_TOKEN}/${method}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      },
    );
    const data = await response.json().catch(() => null);
    return { ok: Boolean(data?.ok), skipped: false, data };
  } catch {
    return { ok: false, skipped: false, data: null };
  }
}

/**
 * @param {Record<string, any>} env
 * @param {string|number} chatId
 * @param {{ bytes: Uint8Array, type: string, filename: string }} photo
 * @param {string} caption
 */
export async function sendPhoto(env, chatId, photo, caption) {
  if (!env.BOT_TOKEN) return { ok: false, skipped: true, data: null };
  const form = new FormData();
  form.append("chat_id", String(chatId));
  form.append("caption", caption);
  form.append(
    "photo",
    new Blob([photo.bytes], { type: photo.type }),
    photo.filename,
  );
  try {
    const response = await fetch(
      `${API_BASE}/bot${env.BOT_TOKEN}/sendPhoto`,
      { method: "POST", body: form },
    );
    const data = await response.json().catch(() => null);
    return { ok: Boolean(data?.ok), skipped: false, data };
  } catch {
    return { ok: false, skipped: false, data: null };
  }
}

/**
 * @param {Record<string, any>} env
 * @param {string|number} chatId
 * @param {string} text
 * @param {Record<string, any>} [keyboard]
 */
export function sendMessage(env, chatId, text, keyboard) {
  return tgCall(env, "sendMessage", {
    chat_id: chatId,
    text,
    disable_web_page_preview: true,
    ...(keyboard ? { reply_markup: keyboard } : {}),
  });
}

/**
 * @param {Record<string, any>} env
 * @param {string} callbackId
 * @param {string} text
 */
export function answerCallbackQuery(env, callbackId, text) {
  return tgCall(env, "answerCallbackQuery", {
    callback_query_id: callbackId,
    text,
    show_alert: false,
  });
}

/**
 * @param {Record<string, any>} env
 * @param {string|number} chatId
 * @param {number} messageId
 */
export function clearKeyboard(env, chatId, messageId) {
  return tgCall(env, "editMessageReplyMarkup", {
    chat_id: chatId,
    message_id: messageId,
    reply_markup: { inline_keyboard: [] },
  });
}
