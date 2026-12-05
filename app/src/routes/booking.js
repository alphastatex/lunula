// LUNULA — публичная запись, «мои записи» и админ-CRM.
import { verifyInitData } from "../init-data.js";
import { createRateLimiter } from "../rate-limit.js";
import {
  DAY_SEC,
  dayRange,
  moscowDayStart,
  moscowEpoch,
  nowSeconds,
  parseDate,
  parseTime,
  slotLabel,
  weekdayOf,
} from "../lunula/time.js";
import { generateSlots } from "../lunula/slots.js";
import { ownerText } from "../lunula/reminders.js";
import { processDueNotifications } from "../lunula/process-reminders.js";
import { APPOINTMENT_STATUSES } from "../lunula/status.js";
import { badRequest, unauthorized, notFound, conflict } from "../lunula/errors.js";
import {
  MAX_APPOINTMENT_REFS,
  createRefsToken,
  decodeRefData,
  verifyRefsToken,
} from "../lunula/refs.js";

function extractInitData(request) {
  const header = request.headers["x-telegram-init-data"];
  if (typeof header === "string" && header) return header;
  const body = request.body || {};
  if (typeof body.initData === "string" && body.initData) return body.initData;
  const query = request.query || {};
  return typeof query.initData === "string" ? query.initData : "";
}

function resolveIdentity(request, config, { required, allowWeb = false }) {
  if (config.telegramBotToken) {
    const raw = extractInitData(request);
    if (raw) {
      const verified = verifyInitData(raw, config.telegramBotToken);
      if (!verified || !verified.user || !verified.user.id) throw unauthorized();
      return { telegramUserId: String(verified.user.id), user: verified.user, source: "telegram" };
    }
    if (allowWeb && config.webBooking) {
      return { telegramUserId: "", user: null, source: "web" };
    }
    if (required) throw unauthorized();
    return null;
  }
  // Без токена (локальная проверка/тесты): dev-идентичность из запроса.
  const body = request.body || {};
  const query = request.query || {};
  const id = body.telegramUserId ?? query.telegramUserId ?? "dev";
  return { telegramUserId: String(id), user: null, source: "web" };
}

function readPrice(service) {
  return {
    slug: service.slug,
    name: service.name,
    durationMin: service.durationMin,
    priceRub: service.priceRub,
    bufferMin: service.bufferMin,
  };
}

export function registerBookingRoutes(app, { config, repository, telegram, log }) {
  const allowBooking = createRateLimiter({ windowMs: 60_000, max: 10 });

  app.get("/api/services", async () => {
    return { ok: true, services: await repository.listServices() };
  });

  app.get("/api/masters", async (request) => {
    const service = String((request.query && request.query.service) || "").trim();
    if (!service) return { ok: true, masters: await repository.listMasters() };
    return { ok: true, masters: await repository.listMastersForService(service) };
  });

  app.get("/api/availability", async (request, reply) => {
    const masterSlug = String(request.query.master || "").trim();
    const serviceSlug = String(request.query.service || "").trim();
    const date = String(request.query.date || "").trim();

    const service = serviceSlug ? await repository.getService(serviceSlug) : null;
    const master = masterSlug ? await repository.getMaster(masterSlug) : null;
    if (!service) return reply.code(400).send({ ok: false, error: "Выберите услугу." });
    if (!master) return reply.code(400).send({ ok: false, error: "Выберите мастера." });

    const parts = parseDate(date);
    if (!parts) return reply.code(400).send({ ok: false, error: "Выберите дату." });

    const dayStart = moscowDayStart(parts);
    const dayEnd = dayStart + DAY_SEC;
    const hours = await repository.getWorkingHours(master.slug, weekdayOf(parts));

    if (!hours || !hours.active) {
      return {
        ok: true,
        date,
        service: readPrice(service),
        master: { slug: master.slug, name: master.name },
        bufferMin: service.bufferMin,
        slots: [],
      };
    }

    const [timeOff, booked] = await Promise.all([
      repository.listTimeOff(master.slug, dayStart, dayEnd),
      repository.listBookedStarts(master.slug, dayStart, dayEnd + 3 * 3600),
    ]);

    const slots = generateSlots({
      dayStart,
      openMin: hours.startMin,
      closeMin: hours.endMin,
      durationMin: service.durationMin,
      bufferMin: service.bufferMin,
      occupied: booked,
      timeOff,
      now: nowSeconds(),
    }).map((slot) => ({
      start: slot.start,
      end: slot.end,
      time: slotLabel(slot.start),
    }));

    return {
      ok: true,
      date,
      service: readPrice(service),
      master: { slug: master.slug, name: master.name },
      bufferMin: service.bufferMin,
      slots,
    };
  });

  app.post("/api/appointments", async (request, reply) => {
    if (!allowBooking(request.ip)) {
      return reply.code(429).send({ ok: false, error: "Слишком много попыток. Подождите минуту." });
    }

    const body = request.body || {};
    if (String(body.website || "").trim()) {
      return reply.code(201).send({ ok: true });
    }

    const identity = resolveIdentity(request, config, { required: true, allowWeb: true });

    const name = String(body.name || "").trim().slice(0, 200);
    const phone = String(body.phone || body.contact || "").trim().slice(0, 200);
    if (!name || !phone) {
      return reply.code(400).send({ ok: false, error: "Укажите имя и телефон." });
    }
    if (!body.service || !body.master || !body.date || !body.slotStart) {
      return reply.code(400).send({ ok: false, error: "Заполните услугу, мастера, дату и время." });
    }

    const idempotencyKey =
      String(request.headers["x-idempotency-key"] || body.idempotencyKey || "").trim();

    const result = await repository.createAppointment({
      clientName: name,
      phone,
      telegramUserId: identity.telegramUserId,
      source: identity.source,
      masterSlug: body.master,
      serviceSlug: body.service,
      date: body.date,
      slotStart: Number(body.slotStart),
      comment: body.comment,
      idempotencyKey,
    });

    if (result.created && config.telegramChatId) {
      try {
        await telegram.sendMessage(
          config.telegramChatId,
          ownerText({
            code: result.appointment.code,
            slotStart: result.appointment.slotStart,
            serviceName: result.appointment.serviceName,
            masterName: result.appointment.masterName,
            name: result.appointment.clientName,
            phone: result.appointment.phone,
          }),
        );
      } catch (error) {
        log.warn({ err: error }, "owner notification failed");
      }
    }

    const payload = { ok: true, appointment: result.appointment };
    if (identity.source === "web") {
      payload.refsToken = createRefsToken(config.sessionSecret, result.appointment.id);
    }
    return reply.code(result.created ? 201 : 200).send(payload);
  });

  app.put(
    "/api/appointments/:id/refs",
    { bodyLimit: 5 * 1024 * 1024 },
    async (request, reply) => {
      const id = String(request.params.id || "");
      const body = request.body || {};
      const appointment = await repository.getAppointment(id);
      if (!appointment) throw notFound("Запись не найдена.");
      if (appointment.status === "cancelled" || appointment.status === "no_show") {
        return reply.code(409).send({ ok: false, error: "Запись отменена." });
      }

      let telegramUserId = null;
      if (config.telegramBotToken) {
        const raw = extractInitData(request);
        if (raw) {
          const verified = verifyInitData(raw, config.telegramBotToken);
          if (!verified || !verified.user || !verified.user.id) throw unauthorized();
          telegramUserId = String(verified.user.id);
          if (
            !appointment.telegramUserId ||
            String(appointment.telegramUserId) !== telegramUserId
          ) {
            return reply.code(403).send({ ok: false, error: "Эта запись вам не принадлежит." });
          }
        }
      }

      if (telegramUserId == null) {
        const tokenOk =
          config.webBooking && verifyRefsToken(config.sessionSecret, id, body.refsToken);
        if (!tokenOk || appointment.source !== "web") {
          return reply.code(401).send({ ok: false, error: "unauthorized" });
        }
      }

      const rows = Array.isArray(body.refs) ? body.refs : [];
      if (rows.length > MAX_APPOINTMENT_REFS) {
        return reply.code(400).send({ ok: false, error: "Можно приложить не больше 3 фото." });
      }
      const parsed = rows.map((row, index) => {
        const decoded = decodeRefData(row && row.data);
        return { index, mime: decoded.mime, bytes: decoded.bytes };
      });

      const refs = await repository.replaceAppointmentRefs(id, parsed);
      return { ok: true, refs };
    },
  );

  app.get("/api/appointments/me", async (request) => {
    const identity = resolveIdentity(request, config, { required: true });
    return {
      ok: true,
      appointments: await repository.listAppointmentsByUser(identity.telegramUserId),
    };
  });

  app.post("/api/appointments/:id/cancel", async (request) => {
    const identity = resolveIdentity(request, config, { required: true });
    const appointment = await repository.cancelAppointment(request.params.id, {
      telegramUserId: identity.telegramUserId,
    });
    return { ok: true, appointment };
  });

  // --- Admin CRM ---

  app.get("/api/admin/appointments", async (request, reply) => {
    const query = request.query || {};
    if (query.status && !APPOINTMENT_STATUSES.includes(query.status)) {
      return reply.code(400).send({ ok: false, error: "Неизвестный статус." });
    }
    if (query.source && !["web", "telegram"].includes(query.source)) {
      return reply.code(400).send({ ok: false, error: "Неизвестный источник." });
    }
    const appointments = await repository.listAdminAppointments({
      from: query.from,
      to: query.to,
      masterSlug: query.master,
      status: query.status,
      source: query.source,
    });
    for (const appointment of appointments) {
      appointment.refs = await repository.listAppointmentRefs(appointment.id);
    }
    return { ok: true, appointments };
  });

  app.get("/api/admin/appointments/:id", async (request) => {
    const appointment = await repository.getAppointment(request.params.id);
    if (!appointment) throw notFound("Запись не найдена.");
    appointment.refs = await repository.listAppointmentRefs(appointment.id);
    return { ok: true, appointment };
  });

  app.get("/api/admin/appointments/:id/refs", async (request) => {
    const appointment = await repository.getAppointment(request.params.id);
    if (!appointment) throw notFound("Запись не найдена.");
    return { ok: true, refs: await repository.listAppointmentRefs(request.params.id) };
  });

  app.get("/api/admin/appointments/:id/refs/:index", async (request, reply) => {
    const index = Number(request.params.index);
    const ref = Number.isInteger(index)
      ? await repository.getAppointmentRef(request.params.id, index)
      : null;
    if (!ref) throw notFound("Изображение не найдено.");
    return reply
      .header("cache-control", "private, no-store")
      .header("x-content-type-options", "nosniff")
      .type(ref.mime)
      .send(ref.bytes);
  });

  app.patch("/api/admin/appointments/:id", async (request) => {
    const status = String((request.body && request.body.status) || "");
    const appointment = await repository.updateAppointmentStatus(request.params.id, status);
    return { ok: true, appointment };
  });

  app.get("/api/admin/masters", async () => {
    return { ok: true, masters: await repository.listMasters() };
  });

  app.get("/api/admin/schedule", async (request, reply) => {
    const master = String((request.query && request.query.master) || "").trim();
    if (!master) return reply.code(400).send({ ok: false, error: "Выберите мастера." });
    return { ok: true, ...(await repository.getSchedule(master)) };
  });

  app.put("/api/admin/working-hours/:master", async (request) => {
    const rows = Array.isArray(request.body) ? request.body : request.body && request.body.days;
    const schedule = await repository.saveWorkingHours(request.params.master, rows);
    return { ok: true, ...schedule };
  });

  app.post("/api/admin/time-off", async (request, reply) => {
    const body = request.body || {};
    const masterSlug = String(body.masterSlug || body.master || "").trim();
    let startsAt = Number(body.startsAt);
    let endsAt = Number(body.endsAt);

    if ((!startsAt || !endsAt) && body.date) {
      const startMin = parseTime(body.start);
      const endMin = parseTime(body.end);
      if (startMin == null || endMin == null) {
        return reply.code(400).send({ ok: false, error: "Укажите время начала и конца." });
      }
      startsAt = moscowEpoch(body.date, startMin);
      endsAt = moscowEpoch(body.date, endMin);
    }

    const block = await repository.createTimeOff({
      masterSlug,
      startsAt,
      endsAt,
      reason: body.reason,
    });
    return reply.code(201).send({ ok: true, timeOff: block });
  });

  app.delete("/api/admin/time-off/:id", async (request) => {
    await repository.deleteTimeOff(request.params.id);
    return { ok: true };
  });

  app.post("/api/admin/reminders/run", async () => {
    return { ok: true, ...(await processDueNotifications({ repository, telegram, log })) };
  });

  app.get("/api/admin/health", async () => ({ ok: true, now: nowSeconds() }));
}
