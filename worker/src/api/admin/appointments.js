// LUNULA — админ-записи: список за диапазон, карточка, смена статуса.
import {
  appointmentCode,
  cancelAppointmentById,
} from "../../lib/booking.js";
import {
  APPOINTMENT_STATUSES,
  evaluateTransition,
  isAppointmentStatus,
} from "../../lib/appointment-status.js";
import { ApiError } from "../../lib/errors.js";
import { readJson, requireSlug, requireString } from "../../lib/http.js";
import {
  DAY_SEC,
  addDays,
  dateString,
  moscowDateOf,
  moscowDayStart,
  nowSeconds,
  parseDate,
  slotLabel,
} from "../../lib/time.js";

const MAX_RANGE_DAYS = 62;
const DEFAULT_RANGE_DAYS = 14;

/**
 * @param {any} row
 * @param {Array<{id:string,url:string,contentType:string}>} [references]
 */
function serialize(row, references = []) {
  const slotStart = Number(row.slotStart);
  const slotEnd = Number(row.slotEnd);
  return {
    id: row.id,
    code: appointmentCode(row.id),
    status: row.status,
    slotStart,
    slotEnd,
    date: dateString(moscowDateOf(slotStart)),
    time: slotLabel(slotStart),
    master: { slug: row.masterSlug, name: row.masterName },
    service: { slug: row.serviceSlug, name: row.serviceName },
    client: { name: row.clientName, phone: row.clientPhone },
    comment: row.comment ?? null,
    references,
    createdAt: Number(row.createdAt),
  };
}

/**
 * @param {Record<string, any>} env
 * @param {string[]} appointmentIds
 */
async function loadReferences(env, appointmentIds) {
  /** @type {Map<string, Array<{id:string,url:string,contentType:string}>>} */
  const map = new Map();
  if (!appointmentIds.length) return map;

  try {
    for (let offset = 0; offset < appointmentIds.length; offset += 80) {
      const chunk = appointmentIds.slice(offset, offset + 80);
      const placeholders = chunk.map(() => "?").join(",");
      const { results } = await env.DB.prepare(
        `SELECT id, appointment_id AS appointmentId,
                content_type AS contentType
           FROM appointment_references
          WHERE appointment_id IN (${placeholders})
          ORDER BY sort`,
      )
        .bind(...chunk)
        .all();

      for (const row of results ?? []) {
        const list = map.get(row.appointmentId) ?? [];
        list.push({
          id: row.id,
          url: `/api/admin/references/${row.id}`,
          contentType: row.contentType,
        });
        map.set(row.appointmentId, list);
      }
    }
  } catch {
    // Без миграции/таблицы записи всё равно показываем.
  }
  return map;
}

const SELECT_APPOINTMENT = `SELECT a.id, a.status, a.slot_start AS slotStart,
         a.slot_end AS slotEnd, a.comment, a.created_at AS createdAt,
         c.name AS clientName, c.phone AS clientPhone,
         m.slug AS masterSlug, m.name_ru AS masterName,
         s.slug AS serviceSlug, s.name_ru AS serviceName
    FROM appointments a
    JOIN clients c ON c.id = a.client_id
    JOIN masters m ON m.id = a.master_id
    JOIN services s ON s.id = a.service_id`;

/**
 * @param {Record<string, any>} env
 * @param {string} id
 */
async function loadAdminAppointment(env, id) {
  const row = await env.DB.prepare(`${SELECT_APPOINTMENT} WHERE a.id = ?`)
    .bind(id)
    .first();
  if (!row) throw new ApiError("NOT_FOUND", "Запись не найдена.");
  const references = await loadReferences(env, [id]);
  return serialize(row, references.get(id) ?? []);
}

/**
 * @param {Record<string, any>} env
 * @param {URLSearchParams} query
 */
export async function listAdminAppointments(env, query) {
  const today = moscowDateOf(nowSeconds());
  const fromStr = (query.get("from") || dateString(today)).trim();
  const fromParts = parseDate(fromStr);
  if (!fromParts) throw new ApiError("VALIDATION", "Некорректная дата «from».");

  const toStr = (
    query.get("to") || dateString(addDays(fromParts, DEFAULT_RANGE_DAYS - 1))
  ).trim();
  const toParts = parseDate(toStr);
  if (!toParts) throw new ApiError("VALIDATION", "Некорректная дата «to».");

  const rangeStart = moscowDayStart(fromParts);
  const rangeEnd = moscowDayStart(toParts) + DAY_SEC;
  if (rangeEnd <= rangeStart) {
    throw new ApiError("VALIDATION", "Конец диапазона должен быть позже начала.");
  }
  if ((rangeEnd - rangeStart) / DAY_SEC > MAX_RANGE_DAYS) {
    throw new ApiError("VALIDATION", "Диапазон не может быть больше 62 дней.");
  }

  const status = (query.get("status") || "").trim();
  if (status && !isAppointmentStatus(status)) {
    throw new ApiError(
      "VALIDATION",
      `Статус должен быть одним из: ${APPOINTMENT_STATUSES.join(", ")}.`,
    );
  }

  const master = (query.get("master") || "").trim();
  const masterSlug = master ? requireSlug(master, "master") : "";

  let sql = `${SELECT_APPOINTMENT}
    WHERE a.slot_start >= ? AND a.slot_start < ?`;
  /** @type {any[]} */
  const params = [rangeStart, rangeEnd];
  if (masterSlug) {
    sql += " AND m.slug = ?";
    params.push(masterSlug);
  }
  if (status) {
    sql += " AND a.status = ?";
    params.push(status);
  }
  sql += " ORDER BY a.slot_start, m.sort, s.name_ru";

  const { results } = await env.DB.prepare(sql).bind(...params).all();
  const rows = results ?? [];
  const references = await loadReferences(
    env,
    rows.map((row) => row.id),
  );
  return {
    range: { from: fromStr, to: toStr },
    appointments: rows.map((row) =>
      serialize(row, references.get(row.id) ?? []),
    ),
  };
}

/**
 * @param {Record<string, any>} env
 * @param {string} id
 */
export async function getAdminAppointment(env, id) {
  return { appointment: await loadAdminAppointment(env, id) };
}

/**
 * @param {Record<string, any>} env
 * @param {Request} request
 * @param {string} id
 */
export async function updateAdminAppointmentStatus(env, request, id) {
  const body = await readJson(request);
  const status = requireString(body?.status, "status");
  if (!isAppointmentStatus(status)) {
    throw new ApiError(
      "VALIDATION",
      `Статус должен быть одним из: ${APPOINTMENT_STATUSES.join(", ")}.`,
    );
  }

  const current = await env.DB.prepare(
    "SELECT status, slot_start AS slotStart FROM appointments WHERE id = ?",
  )
    .bind(id)
    .first();
  if (!current) throw new ApiError("NOT_FOUND", "Запись не найдена.");

  const now = nowSeconds();
  const verdict = evaluateTransition({
    from: current.status,
    to: status,
    slotStart: Number(current.slotStart),
    now,
  });

  if (!verdict.ok) {
    if (verdict.reason === "too-early") {
      throw new ApiError(
        "CONFLICT",
        "Статус «завершена» или «неявка» доступен только после начала визита.",
      );
    }
    throw new ApiError("CONFLICT", "Недопустимый переход статуса.");
  }

  if (!verdict.noop) {
    if (status === "cancelled") {
      await cancelAppointmentById(env, id);
    } else {
      await env.DB.prepare(
        "UPDATE appointments SET status = ?, updated_at = ? WHERE id = ?",
      )
        .bind(status, now, id)
        .run();
    }
  }

  return { appointment: await loadAdminAppointment(env, id) };
}
