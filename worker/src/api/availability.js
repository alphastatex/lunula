// LUNULA — GET /api/availability?master=&service=&date=YYYY-MM-DD
import { ApiError } from "../lib/errors.js";
import { generateSlots } from "../lib/slots.js";
import {
  DAY_SEC,
  moscowDayStart,
  nowSeconds,
  parseDate,
  slotLabel,
  weekdayOf,
} from "../lib/time.js";

/**
 * @param {Record<string, any>} env
 * @param {{ masterSlug:string, serviceSlug:string, dateStr:string }} input
 */
export async function computeAvailability(env, input) {
  const { masterSlug, serviceSlug, dateStr } = input;

  const parts = parseDate(dateStr);
  if (!parts) {
    throw new ApiError("VALIDATION", "Некорректная дата.");
  }

  // Два независимых чтения — одним batch.
  const [serviceResult, masterResult] = await env.DB.batch([
    env.DB.prepare(
      `SELECT id, slug, name_ru AS name,
              duration_min AS durationMin, buffer_min AS bufferMin
         FROM services
        WHERE slug = ? AND active = 1`,
    ).bind(serviceSlug),
    env.DB.prepare(
      "SELECT id, slug, name_ru AS name FROM masters WHERE slug = ? AND active = 1",
    ).bind(masterSlug),
  ]);

  const service = serviceResult.results?.[0] ?? null;
  if (!service) {
    throw new ApiError("NOT_FOUND", "Услуга не найдена.");
  }

  const master = masterResult.results?.[0] ?? null;
  if (!master) {
    throw new ApiError("NOT_FOUND", "Мастер не найден.");
  }

  const weekday = weekdayOf(parts);
  const dayStart = moscowDayStart(parts);
  const dayEnd = dayStart + DAY_SEC;

  // Независимые чтения после резолва id — одним batch.
  const [linkResult, hoursResult, occupiedResult, timeOffResult] =
    await env.DB.batch([
      env.DB.prepare(
        "SELECT 1 AS ok FROM master_services WHERE master_id = ? AND service_id = ?",
      ).bind(master.id, service.id),
      env.DB.prepare(
        `SELECT start_min AS startMin, end_min AS endMin
           FROM working_hours
          WHERE master_id = ? AND weekday = ? AND active = 1`,
      ).bind(master.id, weekday),
      env.DB.prepare(
        `SELECT slot_start AS slotStart
           FROM appointment_slots
          WHERE master_id = ? AND slot_start >= ? AND slot_start < ?`,
      ).bind(master.id, dayStart, dayEnd),
      env.DB.prepare(
        `SELECT starts_at AS startsAt, ends_at AS endsAt
           FROM time_off
          WHERE master_id = ? AND ends_at > ? AND starts_at < ?`,
      ).bind(master.id, dayStart, dayEnd),
    ]);

  if (!linkResult.results?.[0]) {
    throw new ApiError("NOT_FOUND", "Этот мастер не выполняет выбранную услугу.");
  }

  const hours = hoursResult.results?.[0] ?? null;
  if (!hours) {
    return { service, master, date: dateStr, slots: [] };
  }

  const occupied = new Set(
    (occupiedResult.results ?? []).map((row) => Number(row.slotStart)),
  );
  const timeOff = (timeOffResult.results ?? []).map((row) => ({
    startsAt: Number(row.startsAt),
    endsAt: Number(row.endsAt),
  }));

  const generated = generateSlots({
    dayStart,
    openMin: Number(hours.startMin),
    closeMin: Number(hours.endMin),
    durationMin: Number(service.durationMin),
    bufferMin: Number(service.bufferMin),
    occupied,
    timeOff,
  });

  const threshold = nowSeconds();
  const slots = generated
    .filter((slot) => slot.start > threshold)
    .map((slot) => ({ start: slot.start, label: slotLabel(slot.start) }));

  return { service, master, date: dateStr, slots };
}

/**
 * @param {Record<string, any>} env
 * @param {URLSearchParams} query
 */
export async function listAvailability(env, query) {
  const result = await computeAvailability(env, {
    masterSlug: (query.get("master") || "").trim(),
    serviceSlug: (query.get("service") || "").trim(),
    dateStr: (query.get("date") || "").trim(),
  });

  return {
    date: result.date,
    service: { slug: result.service.slug, name: result.service.name },
    master: { slug: result.master.slug, name: result.master.name },
    slots: result.slots,
  };
}
