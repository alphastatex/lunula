import { createHash, createHmac } from "node:crypto";

const DIRECT_ROOT = "https://api.telegram.org/bot";

export function relaySignature(secret, timestamp, project, method, body) {
  const bodyHash = createHash("sha256").update(body).digest("hex");
  const canonical = `${timestamp}\n${project}\n${method}\n${bodyHash}`;
  return createHmac("sha256", secret).update(canonical).digest("hex");
}

export function createTelegramClient(config, fetchImpl = fetch, now = () => Math.floor(Date.now() / 1000)) {
  const project = (config.telegramProject || "").trim();
  const relaySecret = config.telegramRelaySecret || "";
  let apiRoot;
  let signed = false;

  if (config.telegramBaseUrl) {
    apiRoot = config.telegramBaseUrl + "/tg" + (project ? "/" + encodeURIComponent(project) : "");
    signed = Boolean(project);
    if (signed && !relaySecret) {
      throw new Error("TELEGRAM_RELAY_SECRET is required when TELEGRAM_RELAY_PROJECT is set");
    }
  } else {
    apiRoot = DIRECT_ROOT + config.telegramBotToken;
  }

  async function call(method, payload) {
    const body = JSON.stringify(payload);
    const headers = { "content-type": "application/json" };
    if (signed) {
      const timestamp = String(now());
      headers["x-relay-timestamp"] = timestamp;
      headers["x-relay-signature"] = relaySignature(relaySecret, timestamp, project, method, body);
    }

    const res = await fetchImpl(apiRoot + "/" + method, {
      method: "POST",
      headers,
      body,
    });
    const data = await res.json().catch(() => ({}));
    if (!data.ok) {
      const error = new Error(data.description || "telegram request failed");
      error.code = data.error_code;
      throw error;
    }
    return data.result;
  }

  return {
    sendMessage(chatId, text, extra = {}) {
      return call("sendMessage", { chat_id: chatId, text, ...extra });
    },
    getMe() {
      return call("getMe", {});
    },
    answerCallbackQuery(callbackQueryId, text) {
      return call("answerCallbackQuery", {
        callback_query_id: callbackQueryId,
        text,
        show_alert: false,
      });
    },
    clearKeyboard(chatId, messageId) {
      return call("editMessageReplyMarkup", {
        chat_id: chatId,
        message_id: messageId,
        reply_markup: { inline_keyboard: [] },
      });
    },
  };
}
