// LUNULA — расписание и тексты напоминаний (24ч / 2ч).
import { moscowDateOf, slotLabel } from "./time.js";

export const REMIND_24_SEC = 24 * 60 * 60;
export const REMIND_2_SEC = 2 * 60 * 60;

const MONTHS = [
  "января",
  "февраля",
  "марта",
  "апреля",
  "мая",
  "июня",
  "июля",
  "августа",
  "сентября",
  "октября",
  "ноября",
  "декабря",
];

/**
 * Будущие напоминания для записи. Прошедшие моменты не создаются.
 * @param {number} slotStart
 * @param {number} now
 * @returns {Array<{kind:"remind24"|"remind2", scheduledAt:number}>}
 */
export function buildReminders(slotStart, now) {
  /** @type {Array<{kind:"remind24"|"remind2", scheduledAt:number}>} */
  const rows = [];
  const at24 = slotStart - REMIND_24_SEC;
  const at2 = slotStart - REMIND_2_SEC;
  if (at24 > now) rows.push({ kind: "remind24", scheduledAt: at24 });
  if (at2 > now) rows.push({ kind: "remind2", scheduledAt: at2 });
  return rows;
}

/** @param {number} epochSeconds */
export function formatAppointmentDate(epochSeconds) {
  const parts = moscowDateOf(epochSeconds);
  return `${parts.day} ${MONTHS[parts.month - 1]}`;
}

/**
 * @param {{
 *   code:string, slotStart:number,
 *   serviceName:string, masterName:string,
 *   name?:string, phone?:string
 * }} data
 */
export function ownerText(data) {
  const when = `${formatAppointmentDate(data.slotStart)}, ${slotLabel(data.slotStart)}`;
  const contact = [data.name, data.phone].filter(Boolean).join(", ");
  return [
    "Новая запись в LUNULA",
    `${when}`,
    `${data.serviceName} · ${data.masterName}`,
    contact ? `Клиент: ${contact}` : null,
    `Код: ${data.code}`,
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * @param {{
 *   kind:"remind24"|"remind2", code:string, slotStart:number,
 *   serviceName:string, masterName:string
 * }} data
 */
export function reminderText(data) {
  const when = `${formatAppointmentDate(data.slotStart)}, ${slotLabel(data.slotStart)}`;
  const lead = data.kind === "remind24" ? "Завтра" : "Через 2 часа";
  return [
    `${lead} визит в LUNULA`,
    `${when}`,
    `${data.serviceName} · ${data.masterName}`,
    `Код: ${data.code}`,
  ].join("\n");
}

/** @param {string} appointmentId */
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
