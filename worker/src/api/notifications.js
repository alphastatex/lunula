// LUNULA — cron: отправка созревших напоминаний 24ч/2ч.
import {
  appointmentCode,
  loadAppointmentDetails,
} from "../lib/booking.js";
import { reminderKeyboard, reminderText } from "../lib/reminders.js";
import { sendMessage } from "../lib/telegram.js";
import { nowSeconds } from "../lib/time.js";

/**
 * @param {Record<string, any>} env
 */
export async function processDueNotifications(env) {
  const now = nowSeconds();
  const { results } = await env.DB.prepare(
    `SELECT id, appointment_id AS appointmentId, kind
       FROM notifications
      WHERE status = 'pending' AND scheduled_at <= ?
      ORDER BY scheduled_at
      LIMIT 50`,
  )
    .bind(now)
    .all();

  let processed = 0;
  for (const row of results ?? []) {
    processed += 1;
    const details = await loadAppointmentDetails(env, row.appointmentId);
    const active =
      details &&
      (details.status === "pending" || details.status === "confirmed") &&
      Number(details.slotStart) > now;

    if (!active || !details.telegramUserId) {
      await mark(env, row.id, "skipped");
      continue;
    }

    const result = await sendMessage(
      env,
      details.telegramUserId,
      reminderText({
        kind: row.kind,
        code: appointmentCode(details.id),
        slotStart: Number(details.slotStart),
        serviceName: details.serviceName,
        masterName: details.masterName,
      }),
      reminderKeyboard(details.id),
    );

    const status = result.ok ? "sent" : result.skipped ? "skipped" : "failed";
    await mark(env, row.id, status, result.ok ? now : null);
  }

  return { processed };
}

/**
 * @param {Record<string, any>} env
 * @param {number} id
 * @param {"sent"|"failed"|"skipped"} status
 * @param {number|null} [sentAt]
 */
async function mark(env, id, status, sentAt = null) {
  await env.DB.prepare(
    "UPDATE notifications SET status = ?, sent_at = COALESCE(?, sent_at) WHERE id = ?",
  )
    .bind(status, sentAt, id)
    .run();
}
