// LUNULA — админ-график: мастера, working_hours, time_off.
import { ApiError } from "../../lib/errors.js";
import { readJson, requireSlug } from "../../lib/http.js";
import {
  validateTimeOff,
  validateWorkingHours,
} from "../../lib/schedule-validation.js";
import { nowSeconds } from "../../lib/time.js";

const DEFAULT_START_MIN = 600;
const DEFAULT_END_MIN = 1260;

/**
 * @param {Record<string, any>} env
 * @param {string} slug
 */
async function requireMaster(env, slug) {
  const master = await env.DB.prepare(
    "SELECT id, slug, name_ru AS name FROM masters WHERE slug = ?",
  )
    .bind(slug)
    .first();
  if (!master) throw new ApiError("NOT_FOUND", "Мастер не найден.");
  return master;
}

/** @param {Record<string, any>} env */
export async function listAdminMasters(env) {
  const { results } = await env.DB.prepare(
    "SELECT slug, name_ru AS name, active, sort FROM masters ORDER BY sort, id",
  ).all();
  return {
    masters: (results ?? []).map((row) => ({
      slug: row.slug,
      name: row.name,
      active: Boolean(row.active),
    })),
  };
}

/**
 * @param {Record<string, any>} env
 * @param {string} masterSlug
 */
export async function getAdminSchedule(env, masterSlug) {
  const master = await requireMaster(env, masterSlug);

  const [hoursResult, offResult] = await env.DB.batch([
    env.DB.prepare(
      `SELECT weekday, start_min AS startMin, end_min AS endMin, active
         FROM working_hours
        WHERE master_id = ?
        ORDER BY weekday`,
    ).bind(master.id),
    env.DB.prepare(
      `SELECT id, starts_at AS startsAt, ends_at AS endsAt, reason
         FROM time_off
        WHERE master_id = ? AND ends_at > ?
        ORDER BY starts_at`,
    ).bind(master.id, nowSeconds()),
  ]);

  const byWeekday = new Map(
    (hoursResult.results ?? []).map((row) => [
      Number(row.weekday),
      {
        weekday: Number(row.weekday),
        startMin: Number(row.startMin),
        endMin: Number(row.endMin),
        active: Boolean(row.active),
      },
    ]),
  );
  const workingHours = Array.from({ length: 7 }, (_, weekday) =>
    byWeekday.get(weekday) ?? {
      weekday,
      startMin: DEFAULT_START_MIN,
      endMin: DEFAULT_END_MIN,
      active: false,
    },
  );

  return {
    master: { slug: master.slug, name: master.name },
    workingHours,
    timeOff: (offResult.results ?? []).map((row) => ({
      id: Number(row.id),
      startsAt: Number(row.startsAt),
      endsAt: Number(row.endsAt),
      reason: row.reason ?? null,
    })),
  };
}

/**
 * @param {Record<string, any>} env
 * @param {string} masterSlug
 * @param {Request} request
 */
export async function saveAdminWorkingHours(env, masterSlug, request) {
  const master = await requireMaster(env, masterSlug);
  const body = await readJson(request);
  const days = validateWorkingHours(body?.days);

  await env.DB.batch([
    env.DB.prepare("DELETE FROM working_hours WHERE master_id = ?").bind(
      master.id,
    ),
    ...days.map((day) =>
      env.DB.prepare(
        `INSERT INTO working_hours (master_id, weekday, start_min, end_min, active)
         VALUES (?, ?, ?, ?, ?)`,
      ).bind(
        master.id,
        day.weekday,
        day.startMin,
        day.endMin,
        day.active,
      ),
    ),
  ]);

  return {
    workingHours: days.map((day) => ({
      ...day,
      active: Boolean(day.active),
    })),
  };
}

/**
 * @param {Record<string, any>} env
 * @param {Request} request
 */
export async function createAdminTimeOff(env, request) {
  const body = await readJson(request);
  const masterSlug = requireSlug(body?.master, "master");
  const master = await requireMaster(env, masterSlug);
  const data = validateTimeOff(body, nowSeconds());

  const row = await env.DB.prepare(
    `INSERT INTO time_off (master_id, starts_at, ends_at, reason)
     VALUES (?, ?, ?, ?)
     RETURNING id, starts_at AS startsAt, ends_at AS endsAt, reason`,
  )
    .bind(master.id, data.startsAt, data.endsAt, data.reason)
    .first();

  return {
    status: 201,
    body: {
      timeOff: {
        id: Number(row.id),
        startsAt: Number(row.startsAt),
        endsAt: Number(row.endsAt),
        reason: row.reason ?? null,
      },
    },
  };
}

/**
 * @param {Record<string, any>} env
 * @param {number} id
 */
export async function deleteAdminTimeOff(env, id) {
  const existing = await env.DB.prepare(
    "SELECT id FROM time_off WHERE id = ?",
  )
    .bind(id)
    .first();
  if (!existing) throw new ApiError("NOT_FOUND", "Блокировка не найдена.");
  await env.DB.prepare("DELETE FROM time_off WHERE id = ?").bind(id).run();
  return { ok: true };
}
