// LUNULA — Telegram webhook: callback-кнопки «Подтвердить»/«Отменить».
import {
  cancelAppointmentById,
  confirmAppointmentById,
  getOwnedAppointment,
} from "../lib/booking.js";
import { timingSafeEqual } from "../lib/initdata.js";
import {
  answerCallbackQuery,
  clearKeyboard,
  sendMessage,
} from "../lib/telegram.js";
import { nowSeconds } from "../lib/time.js";

/**
 * @param {Record<string, any>} env
 * @param {Request} request
 * @returns {Promise<{ ok:boolean, status?:number }>}
 */
export async function handleTelegramUpdate(env, request) {
  const expectedSecret = env.TELEGRAM_WEBHOOK_SECRET || "";
  if (expectedSecret) {
    const provided =
      request.headers.get("X-Telegram-Bot-Api-Secret-Token") || "";
    if (!timingSafeEqual(provided, expectedSecret)) {
      return { ok: false, status: 401 };
    }
  }

  /** @type {any} */
  let update = null;
  try {
    update = await request.json();
  } catch {
    return { ok: true };
  }

  const callback = update?.callback_query;
  if (callback) {
    await handleCallback(env, callback);
    return { ok: true };
  }

  const message = update?.message;
  if (
    message?.text &&
    typeof message.text === "string" &&
    message.text.startsWith("/start") &&
    env.MINIAPP_URL
  ) {
    await sendMessage(env, message.chat.id, "Запись в LUNULA — в мини-приложении.", {
      inline_keyboard: [[{ text: "Записаться", web_app: { url: env.MINIAPP_URL } }]],
    });
  }

  return { ok: true };
}

/**
 * @param {Record<string, any>} env
 * @param {any} callback
 */
async function handleCallback(env, callback) {
  const fromId = callback?.from?.id;
  const [action, id] = String(callback?.data || "").split(":");
  const owned = id ? await getOwnedAppointment(env, id, fromId) : null;

  if (!owned) {
    await answerCallbackQuery(env, callback.id, "Запись не найдена");
    return;
  }

  const now = nowSeconds();
  const inFuture = Number(owned.slotStart) > now;

  if (action === "confirm") {
    if (!inFuture) {
      await answerCallbackQuery(env, callback.id, "Визит уже прошёл");
    } else {
      await confirmAppointmentById(env, id);
      await answerCallbackQuery(env, callback.id, "Запись подтверждена");
    }
  } else if (action === "cancel") {
    if (owned.status === "cancelled") {
      await answerCallbackQuery(env, callback.id, "Уже отменена");
    } else if (!inFuture) {
      await answerCallbackQuery(env, callback.id, "Визит уже прошёл");
    } else {
      await cancelAppointmentById(env, id);
      await answerCallbackQuery(env, callback.id, "Запись отменена");
    }
  } else {
    await answerCallbackQuery(env, callback.id, "Неизвестное действие");
  }

  const message = callback.message;
  if (message?.chat?.id && message?.message_id) {
    await clearKeyboard(env, message.chat.id, message.message_id);
  }
}
