import { timingSafeEqual } from "node:crypto";
import { nowSeconds } from "../lunula/time.js";

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ""));
  const right = Buffer.from(String(b || ""));
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

async function handleCallback(app, { repository, telegram }, callback) {
  const fromId = callback && callback.from && callback.from.id;
  const [action, id] = String((callback && callback.data) || "").split(":");
  const appointment = id ? await repository.getAppointment(id) : null;

  if (!appointment || String(appointment.telegramUserId) !== String(fromId)) {
    try {
      await telegram.answerCallbackQuery(callback.id, "Запись не найдена");
    } catch (error) {
      app.log.warn({ err: error }, "callback answer failed");
    }
    return;
  }

  const inFuture = Number(appointment.slotStart) > nowSeconds();
  let text = "Неизвестное действие";

  try {
    if (action === "confirm") {
      if (!inFuture) text = "Визит уже прошёл";
      else if (appointment.status === "confirmed") text = "Уже подтверждена";
      else if (appointment.status === "pending") {
        await repository.updateAppointmentStatus(id, "confirmed");
        text = "Запись подтверждена";
      } else text = "Эту запись уже нельзя подтвердить";
    } else if (action === "cancel") {
      if (appointment.status === "cancelled") text = "Уже отменена";
      else if (!inFuture) text = "Визит уже прошёл";
      else if (appointment.status === "pending" || appointment.status === "confirmed") {
        await repository.cancelAppointment(id, { telegramUserId: fromId });
        text = "Запись отменена";
      } else text = "Эту запись уже нельзя отменить";
    }
    await telegram.answerCallbackQuery(callback.id, text);
  } catch (error) {
    app.log.warn({ err: error }, "callback handling failed");
    try {
      await telegram.answerCallbackQuery(callback.id, "Не удалось изменить запись");
    } catch {
      // Telegram мог уже закрыть callback — не ломаем webhook.
    }
  }

  const message = callback.message;
  if (message && message.chat && message.chat.id && message.message_id) {
    try {
      await telegram.clearKeyboard(message.chat.id, message.message_id);
    } catch (error) {
      app.log.warn({ err: error }, "clear keyboard failed");
    }
  }
}

export function registerTelegramRoutes(app, { config, repository, telegram }) {
  app.post("/telegram/webhook", async (request, reply) => {
    const secret = request.headers["x-telegram-bot-api-secret-token"];

    if (config.webhookSecret) {
      if (!safeEqual(secret, config.webhookSecret)) {
        return reply.code(403).send({ ok: false, error: "invalid webhook secret" });
      }
    }

    const update = request.body || {};

    if (update.callback_query) {
      await handleCallback(app, { repository, telegram }, update.callback_query);
      return { ok: true, handled: "callback" };
    }

    const message = update.message;
    const from = message && message.from;

    if (!message || !from) {
      return { ok: true, ignored: "no message" };
    }

    if (config.allowedUserIds.length > 0) {
      if (!config.allowedUserIds.includes(String(from.id))) {
        return { ok: true, ignored: "sender not allowed" };
      }
    }

    const text = message.text || "";

    if (/^\/start(@\w+)?(\s|$)/i.test(text.trim())) {
      const welcome = "LUNULA — запись в студию в пару касаний. Откройте мини-приложение.";
      const extra =
        config.miniAppUrl.startsWith("https://")
          ? {
              reply_markup: {
                inline_keyboard: [
                  [{ text: "Записаться", web_app: { url: config.miniAppUrl } }],
                ],
              },
            }
          : {};

      try {
        const replyChatId = (message.chat && message.chat.id) || from.id;
        await telegram.sendMessage(replyChatId, welcome, extra);
      } catch (error) {
        app.log.warn({ err: error }, "failed to send mini app button");
      }

      return { ok: true, replied: "start" };
    }

    const lead = await repository.createLead({
      source: "telegram",
      name: [from.first_name, from.last_name].filter(Boolean).join(" ") || "Telegram",
      contact: from.username ? "@" + from.username : String(from.id),
      text,
      telegramUserId: from.id,
    });

    if (config.telegramChatId) {
      try {
        await telegram.sendMessage(
          config.telegramChatId,
          `Новая заявка #${lead.id.slice(0, 8)}: ${text || "(без текста)"}`,
        );
      } catch (error) {
        app.log.warn({ err: error }, "failed to notify about lead");
      }
    }

    return { ok: true, leadId: lead.id };
  });
}
