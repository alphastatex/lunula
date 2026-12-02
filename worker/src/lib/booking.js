// LUNULA — операции над записью, общие для API и Telegram-вебхука.
import {
  deleteReferences,
  referenceStoreAvailable,
} from "./reference-store.js";
import { nowSeconds, slotLabel } from "./time.js";

/** @param {string} id */
export function appointmentCode(id) {
  return String(id).replace(/-/g, "").slice(0, 8).toUpperCase();
}

/**
 * Запись, принадлежащая Telegram-пользователю (иначе null).
 * @param {Record<string, any>} env
 * @param {string} id
 * @param {string|number} telegramId
 */
export async function getOwnedAppointment(env, id, telegramId) {
  const row = await env.DB.prepare(
    `SELECT a.id, a.status, a.slot_start AS slotStart,
            c.telegram_user_id AS telegramUserId
       FROM appointments a
       JOIN clients c ON c.id = a.client_id
      WHERE a.id = ?`,
  )
    .bind(id)
    .first();
  if (!row) return null;
  if (String(row.telegramUserId) !== String(telegramId)) return null;
  return row;
}

/**
 * Отмена: статус + освобождение слотов + снятие напоминаний.
 * @param {Record<string, any>} env
 * @param {string} id
 */
export async function cancelAppointmentById(env, id) {
  const now = nowSeconds();
  const statements = [
    env.DB.prepare(
      "UPDATE appointments SET status = 'cancelled', updated_at = ? WHERE id = ?",
    ).bind(now, id),
    env.DB.prepare(
      "DELETE FROM appointment_slots WHERE appointment_id = ?",
    ).bind(id),
    env.DB.prepare(
      "UPDATE notifications SET status = 'skipped' WHERE appointment_id = ? AND status = 'pending'",
    ).bind(id),
  ];

  // Референсы не обязательны: без хранилища/таблицы отмена всё равно проходит.
  try {
    const { results } = await env.DB.prepare(
      "SELECT r2_key AS r2Key FROM appointment_references WHERE appointment_id = ?",
    )
      .bind(id)
      .all();
    const keys = (results ?? [])
      .map((row) => row.r2Key)
      .filter((key) => typeof key === "string" && key.length > 0);
    if (keys.length && referenceStoreAvailable(env)) {
      try {
        await deleteReferences(env, keys);
      } catch {
        // Осиротевшие объекты уберёт автоочистка.
      }
    }
    statements.push(
      env.DB.prepare(
        "DELETE FROM appointment_references WHERE appointment_id = ?",
      ).bind(id),
    );
  } catch {
    // Таблицы референсов ещё нет — отмена не должна ломаться.
  }

  await env.DB.batch(statements);
}

/**
 * Подтверждение (идемпотентно: уже подтверждённая остаётся как есть).
 * @param {Record<string, any>} env
 * @param {string} id
 */
export async function confirmAppointmentById(env, id) {
  await env.DB.prepare(
    "UPDATE appointments SET status = 'confirmed', updated_at = ? WHERE id = ? AND status = 'pending'",
  )
    .bind(nowSeconds(), id)
    .run();
}

/**
 * Предстоящие записи клиента по Telegram id.
 * @param {Record<string, any>} env
 * @param {string|number} telegramId
 */
export async function listUpcomingForTelegram(env, telegramId) {
  const now = nowSeconds();
  const { results } = await env.DB.prepare(
    `SELECT a.id, a.status, a.slot_start AS slotStart, a.slot_end AS slotEnd,
            m.name_ru AS masterName, s.name_ru AS serviceName
       FROM appointments a
       JOIN clients c ON c.id = a.client_id
       JOIN masters m ON m.id = a.master_id
       JOIN services s ON s.id = a.service_id
      WHERE c.telegram_user_id = ?
        AND a.status IN ('pending', 'confirmed')
        AND a.slot_start >= ?
      ORDER BY a.slot_start`,
  )
    .bind(String(telegramId), now)
    .all();

  return (results ?? []).map((row) => ({
    id: row.id,
    code: appointmentCode(row.id),
    status: row.status,
    slotStart: Number(row.slotStart),
    slotEnd: Number(row.slotEnd),
    time: slotLabel(Number(row.slotStart)),
    masterName: row.masterName,
    serviceName: row.serviceName,
  }));
}

/**
 * Данные записи для текста напоминания.
 * @param {Record<string, any>} env
 * @param {string} id
 */
export async function loadAppointmentDetails(env, id) {
  return env.DB.prepare(
    `SELECT a.id, a.status, a.slot_start AS slotStart,
            c.telegram_user_id AS telegramUserId,
            m.name_ru AS masterName, s.name_ru AS serviceName
       FROM appointments a
       JOIN clients c ON c.id = a.client_id
       JOIN masters m ON m.id = a.master_id
       JOIN services s ON s.id = a.service_id
      WHERE a.id = ?`,
  )
    .bind(id)
    .first();
}
