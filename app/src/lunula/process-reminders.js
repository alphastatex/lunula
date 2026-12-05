// LUNULA — отправка созревших напоминаний 24ч/2ч.
import { nowSeconds } from "./time.js";
import { reminderKeyboard, reminderText } from "./reminders.js";

export async function processDueNotifications({ repository, telegram, log }) {
  const now = nowSeconds();
  const due = await repository.listDueNotifications(now);
  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const row of due) {
    const appointment = await repository.getAppointment(row.appointmentId);
    const active =
      appointment &&
      (appointment.status === "pending" || appointment.status === "confirmed") &&
      Number(appointment.slotStart) > now;

    if (!active || !appointment.telegramUserId) {
      await repository.markNotification(row.id, "skipped", null);
      skipped += 1;
      continue;
    }

    try {
      await telegram.sendMessage(
        appointment.telegramUserId,
        reminderText({
          kind: row.kind,
          code: appointment.code,
          slotStart: Number(appointment.slotStart),
          serviceName: appointment.serviceName,
          masterName: appointment.masterName,
        }),
        { reply_markup: reminderKeyboard(appointment.id) },
      );
      await repository.markNotification(row.id, "sent", now);
      sent += 1;
    } catch (error) {
      if (log) log.warn({ err: error }, "reminder send failed");
      await repository.markNotification(row.id, "failed", null);
      failed += 1;
    }
  }

  return { due: due.length, sent, skipped, failed };
}
