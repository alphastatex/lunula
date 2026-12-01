// LUNULA — записи: создание (атомарно), список «мои записи», отмена.
import { computeAvailability } from "./availability.js";
import {
  appointmentCode,
  cancelAppointmentById,
  getOwnedAppointment,
  listUpcomingForTelegram,
} from "../lib/booking.js";
import { ApiError, toApiError } from "../lib/errors.js";
import {
  optionalText,
  readJson,
  requireInt,
  requireSlug,
  requireString,
} from "../lib/http.js";
import { buildReminders, ownerText } from "../lib/reminders.js";
import { slotStartsFor } from "../lib/slots.js";
import { sendMessage } from "../lib/telegram.js";
import {
  dateString,
  isAlignedToGrid,
  moscowDateOf,
  nowSeconds,
  slotLabel,
} from "../lib/time.js";
import { verifyTurnstile } from "../lib/turnstile.js";

/**
 * @param {Record<string, any>} env
 * @param {string} key
 */
async function findByKey(env, key) {
  return env.DB.prepare(
    `SELECT a.id, a.slot_start AS slotStart, a.slot_end AS slotEnd, a.status,
            a.master_id AS masterId, a.service_id AS serviceId,
            m.slug AS masterSlug, m.name_ru AS masterName,
            s.slug AS serviceSlug, s.name_ru AS serviceName
       FROM appointments a
       JOIN masters m ON m.id = a.master_id
       JOIN services s ON s.id = a.service_id
      WHERE a.idempotency_key = ?
      LIMIT 1`,
  )
    .bind(key)
    .first();
}

/** @param {any} row */
function serialize(row) {
  return {
    appointment: {
      id: row.id,
      code: appointmentCode(row.id),
      status: row.status,
      slotStart: Number(row.slotStart),
      slotEnd: Number(row.slotEnd),
      time: slotLabel(Number(row.slotStart)),
      master: { slug: row.masterSlug, name: row.masterName },
      service: { slug: row.serviceSlug, name: row.serviceName },
    },
  };
}

/**
 * @param {Record<string, any>} env
 * @param {Request} request
 * @param {{ source: string, user: any }} identity
 * @param {ExecutionContext} [ctx]
 */
export async function createAppointment(env, request, identity, ctx) {
  const idempotencyKey = (request.headers.get("X-Idempotency-Key") || "").trim();
  if (idempotencyKey.length < 8 || idempotencyKey.length > 128) {
    throw new ApiError("VALIDATION", "Некорректный ключ идемпотентности.");
  }

  // Повтор с тем же ключом возвращает существующую запись без Turnstile.
  const existing = await findByKey(env, idempotencyKey);
  if (existing) {
    return { status: 200, body: serialize(existing) };
  }

  if (env.TURNSTILE_SECRET) {
    const check = await verifyTurnstile(
      request.headers.get("X-Turnstile-Token") || "",
      env.TURNSTILE_SECRET,
      request.headers.get("CF-Connecting-IP") || undefined,
    );
    if (!check.ok) {
      throw new ApiError("FORBIDDEN", "Не пройдена проверка безопасности.");
    }
  }

  const body = await readJson(request);
  const masterSlug = requireSlug(body?.master, "master");
  const serviceSlug = requireSlug(body?.service, "service");
  const slotStart = requireInt(body?.slotStart, "slotStart");
  const name = requireString(body?.name, "name").slice(0, 120);
  const phone = requireString(body?.phone, "phone").slice(0, 32);
  const comment = optionalText(body?.comment, 300);
  const designId =
    body?.designId == null ? null : requireInt(body.designId, "designId");

  if (phone.replace(/\D/g, "").length < 6) {
    throw new ApiError("VALIDATION", "Укажите корректный телефон.");
  }
  if (name.length < 2) {
    throw new ApiError("VALIDATION", "Укажите имя.");
  }

  const now = nowSeconds();
  if (!isAlignedToGrid(slotStart)) {
    throw new ApiError("VALIDATION", "Время не кратно 15 минутам.");
  }
  if (slotStart <= now) {
    throw new ApiError("VALIDATION", "Это время уже прошло.");
  }

  if (designId != null) {
    const design = await env.DB.prepare(
      "SELECT id FROM designs WHERE id = ? AND active = 1",
    )
      .bind(designId)
      .first();
    if (!design) throw new ApiError("NOT_FOUND", "Дизайн не найден.");
  }

  const dateStr = dateString(moscowDateOf(slotStart));
  const availability = await computeAvailability(env, {
    masterSlug,
    serviceSlug,
    dateStr,
  });

  const target = availability.slots.find((slot) => slot.start === slotStart);
  if (!target) {
    throw new ApiError(
      "CONFLICT",
      "Это время недоступно. Выберите другой слот.",
    );
  }

  const { service, master } = availability;
  const durationMin = Number(service.durationMin);
  const bufferMin = Number(service.bufferMin);
  const slotEnd = slotStart + durationMin * 60;

  const telegramUserId =
    identity.user && identity.user.id != null
      ? String(identity.user.id)
      : null;

  /** @type {{ id: number }|null} */
  let client = null;
  if (telegramUserId) {
    client = await env.DB.prepare(
      "SELECT id FROM clients WHERE telegram_user_id = ?",
    )
      .bind(telegramUserId)
      .first();
  }

  if (client) {
    await env.DB.prepare(
      "UPDATE clients SET name = ?, phone = ? WHERE id = ?",
    )
      .bind(name, phone, client.id)
      .run();
  } else {
    client = await env.DB.prepare(
      `INSERT INTO clients (telegram_user_id, name, phone, created_at)
       VALUES (?, ?, ?, ?)
       RETURNING id`,
    )
      .bind(telegramUserId, name, phone, now)
      .first();
  }

  if (!client) {
    throw new ApiError("INTERNAL", "Не удалось сохранить клиента.");
  }

  const appointmentId = crypto.randomUUID();
  const reminders = buildReminders(slotStart, now);
  const inserts = [
    env.DB.prepare(
      `INSERT INTO appointments
         (id, client_id, master_id, service_id, design_id,
          slot_start, slot_end, status, idempotency_key, comment,
          created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`,
    ).bind(
      appointmentId,
      client.id,
      master.id,
      service.id,
      designId,
      slotStart,
      slotEnd,
      idempotencyKey,
      comment,
      now,
      now,
    ),
    ...slotStartsFor(slotStart, durationMin, bufferMin).map((occupiedStart) =>
      env.DB.prepare(
        `INSERT INTO appointment_slots (master_id, slot_start, appointment_id)
         VALUES (?, ?, ?)`,
      ).bind(master.id, occupiedStart, appointmentId),
    ),
    ...reminders.map((reminder) =>
      env.DB.prepare(
        `INSERT INTO notifications (appointment_id, kind, scheduled_at, status)
         VALUES (?, ?, ?, 'pending')`,
      ).bind(appointmentId, reminder.kind, reminder.scheduledAt),
    ),
  ];

  try {
    await env.DB.batch(inserts);
  } catch (error) {
    // Гонка идемпотентности: параллельный запрос с тем же ключом уже записал.
    const raced = await findByKey(env, idempotencyKey);
    if (raced) {
      return { status: 200, body: serialize(raced) };
    }
    throw toApiError(error);
  }

  if (ctx && env.OWNER_CHAT_ID) {
    ctx.waitUntil(
      sendMessage(
        env,
        env.OWNER_CHAT_ID,
        ownerText({
          code: appointmentCode(appointmentId),
          slotStart,
          serviceName: service.name,
          masterName: master.name,
          name,
          phone,
        }),
      ),
    );
  }

  return {
    status: 201,
    body: {
      appointment: {
        id: appointmentId,
        code: appointmentCode(appointmentId),
        status: "pending",
        slotStart,
        slotEnd,
        time: slotLabel(slotStart),
        date: dateStr,
        master: { slug: master.slug, name: master.name },
        service: { slug: service.slug, name: service.name },
      },
    },
  };
}

/**
 * @param {Record<string, any>} env
 * @param {{ source: string, user: any }} identity
 */
export async function listMyAppointments(env, identity) {
  if (identity.source !== "telegram" || !identity.user?.id) {
    throw new ApiError("UNAUTHORIZED", "Откройте записи внутри Telegram.");
  }

  const upcoming = await listUpcomingForTelegram(env, identity.user.id);
  const now = nowSeconds();

  return {
    appointments: upcoming.map((row) => ({
      ...row,
      date: dateString(moscowDateOf(row.slotStart)),
      canCancel: row.slotStart > now,
    })),
  };
}

/**
 * @param {Record<string, any>} env
 * @param {{ source: string, user: any }} identity
 * @param {string} id
 */
export async function cancelMyAppointment(env, identity, id) {
  if (identity.source !== "telegram" || !identity.user?.id) {
    throw new ApiError("UNAUTHORIZED", "Откройте записи внутри Telegram.");
  }

  const owned = await getOwnedAppointment(env, id, identity.user.id);
  if (!owned) {
    throw new ApiError("NOT_FOUND", "Запись не найдена.");
  }
  if (owned.status === "cancelled") {
    return { ok: true, status: "cancelled" };
  }
  if (owned.status === "completed" || owned.status === "no_show") {
    throw new ApiError("CONFLICT", "Эту запись нельзя отменить.");
  }
  if (Number(owned.slotStart) <= nowSeconds()) {
    throw new ApiError("CONFLICT", "Визит уже прошёл.");
  }

  await cancelAppointmentById(env, id);
  return { ok: true, status: "cancelled" };
}
