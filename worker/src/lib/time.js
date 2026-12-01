// LUNULA — время: сетка 15 мин, хранение Unix-секунды UTC,
// отображение Europe/Moscow (UTC+3, без перехода на летнее время).

export const GRID_MIN = 15;
export const MOSCOW_OFFSET_SEC = 3 * 60 * 60;
export const DAY_SEC = 24 * 60 * 60;

/**
 * @typedef {{ year:number, month:number, day:number }} DateParts
 */

/**
 * @param {string} value YYYY-MM-DD
 * @returns {DateParts|null}
 */
export function parseDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || "");
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

/** @param {DateParts} parts */
export function dateString(parts) {
  const month = String(parts.month).padStart(2, "0");
  const day = String(parts.day).padStart(2, "0");
  return `${parts.year}-${month}-${day}`;
}

/**
 * @param {DateParts} parts
 * @param {number} days
 * @returns {DateParts}
 */
export function addDays(parts, days) {
  const date = new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day + Number(days)),
  );
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
}

/** Начало московских суток в Unix-секундах UTC. @param {DateParts} parts */
export function moscowDayStart(parts) {
  return (
    Date.UTC(parts.year, parts.month - 1, parts.day) / 1000 -
    MOSCOW_OFFSET_SEC
  );
}

/** День недели (0 = воскресенье) для московской даты. @param {DateParts} parts */
export function weekdayOf(parts) {
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
}

/** Московская дата из Unix-секунд. @param {number} epochSeconds */
export function moscowDateOf(epochSeconds) {
  const shifted = new Date((epochSeconds + MOSCOW_OFFSET_SEC) * 1000);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  };
}

/** Подпись слота в Москве: HH:MM. @param {number} epochSeconds */
export function slotLabel(epochSeconds) {
  const shifted = new Date((epochSeconds + MOSCOW_OFFSET_SEC) * 1000);
  const hours = String(shifted.getUTCHours()).padStart(2, "0");
  const minutes = String(shifted.getUTCMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

/** @param {number} epochSeconds */
export function isAlignedToGrid(epochSeconds) {
  return epochSeconds % (GRID_MIN * 60) === 0;
}

export function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}
