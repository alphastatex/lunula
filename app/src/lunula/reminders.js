// LUNULA — расписание и тексты напоминаний (24ч / 2ч).
import { moscowDateOf, slotLabel } from "./time.js";

export const REMIND_24_SEC = 24 * 60 * 60;
export const REMIND_2_SEC = 2 * 60 * 60;

const MONTHS = [
  "января", "февраля", "марта", "апреля", "мая", "июня",
  "июля", "августа", "сентября", "октября", "ноября", "декабря",
];

export function buildReminders(slotStart, now) {
  const rows = [];
  const at24 = slotStart - REMIND_24_SEC;
  const at2 = slotStart - REMIND_2_SEC;
  if (at24 > now) rows.push({ kind: "remind24", scheduledAt: at24 });
  if (at2 > now) rows.push({ kind: "remind2", scheduledAt: at2 });
  return rows;
}

export function formatAppointmentDate(epochSeconds) {
  const parts = moscowDateOf(epochSeconds);
  return `${parts.day} ${MONTHS[parts.month - 1]}`;
}

export function ownerText({ code, slotStart, serviceName, masterName, name, phone }) {
  const when = `${formatAppointmentDate(slotStart)}, ${slotLabel(slotStart)}`;
  const contact = [name, phone].filter(Boolean).join(", ");
  return [
    "Новая запись в LUNULA",
    when,
    `${serviceName} · ${masterName}`,
    contact ? `Клиент: ${contact}` : null,
    `Код: ${code}`,
  ].filter(Boolean).join("\n");
}

export function reminderText({ kind, code, slotStart, serviceName, masterName }) {
  const when = `${formatAppointmentDate(slotStart)}, ${slotLabel(slotStart)}`;
  const lead = kind === "remind24" ? "Завтра" : "Через 2 часа";
  return [
    `${lead} визит в LUNULA`,
    when,
    `${serviceName} · ${masterName}`,
    `Код: ${code}`,
  ].join("\n");
}

export function reminderKeyboard(appointmentId) {
  return {
    inline_keyboard: [
      [
        { text: "Подтвердить", callback_data: `confirm:${appointmentId}` },
        { text: "Отменить", callback_data: `cancel:${appointmentId}` },
      ],
    ],
  };
}
