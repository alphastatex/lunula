import { createRateLimiter } from "../rate-limit.js";
import { verifyInitData } from "../init-data.js";

export function registerPublicRoutes(app, { config, repository, telegram }) {
  const allow = createRateLimiter();

  app.post("/api/public/leads", async (request, reply) => {
    if (!allow(request.ip)) {
      return reply.code(429).send({ ok: false, error: "too many requests" });
    }

    const body = request.body || {};

    // Honeypot: скрытое поле, люди его не заполняют.
    if (String(body.website || "").trim()) {
      return reply.code(201).send({ ok: true });
    }

    // Если токен задан — заявку принимаем только с валидным Telegram initData.
    // Без токена проверка невозможна (локальная разработка/тесты).
    let telegramUserId;
    if (config.telegramBotToken) {
      const verified = verifyInitData(
        typeof body.initData === "string" ? body.initData : "",
        config.telegramBotToken
      );
      if (!verified || !verified.user || !verified.user.id) {
        return reply.code(401).send({ ok: false, error: "invalid initData" });
      }
      telegramUserId = verified.user.id;
    }

    const name = String(body.name || "").trim().slice(0, 200);
    const contact = String(body.contact || "").trim().slice(0, 200);
    const text = String(body.text || "").trim().slice(0, 2000);

    if (!name || !contact) {
      return reply.code(400).send({ ok: false, error: "name and contact are required" });
    }

    const lead = await repository.createLead({
      source: "mini-app",
      name,
      contact,
      text,
      telegramUserId,
    });

    if (config.telegramChatId) {
      try {
        await telegram.sendMessage(
          config.telegramChatId,
          `Заявка из Mini App: ${name}, ${contact}${text ? " — " + text : ""}`
        );
      } catch (error) {
        app.log.warn({ err: error }, "failed to notify about lead");
      }
    }

    return reply.code(201).send({ ok: true, leadId: lead.id });
  });
}
