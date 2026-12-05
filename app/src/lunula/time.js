// LUNULA — время: сетка 15 мин, хранение Unix-секунды UTC,
// отображение Europe/Moscow (UTC+3, без перехода на летнее время).

export const GRID_MIN = 15;
export const MOSCOW_OFFSET_SEC = 3 * 60 * 60;
export const DAY_SEC = 24 * 60 * 60;
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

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

export function dateString(parts) {
  const month = String(parts.month).padStart(2, "0");
  const day = String(parts.day).padStart(2, "0");
  return `${parts.year}-${month}-${day}`;
}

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

/** Начало московских суток в Unix-секундах UTC. */
export function moscowDayStart(parts) {
  return Date.UTC(parts.year, parts.month - 1, parts.day) / 1000 - MOSCOW_OFFSET_SEC;
}

/** День недели (0 = воскресенье) для московской даты. */
export function weekdayOf(parts) {
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
}

/** Московская дата из Unix-секунд. */
export function moscowDateOf(epochSeconds) {
  const shifted = new Date((epochSeconds + MOSCOW_OFFSET_SEC) * 1000);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  };
}

/** Подпись слота в Москве: HH:MM. */
export function slotLabel(epochSeconds) {
  const shifted = new Date((epochSeconds + MOSCOW_OFFSET_SEC) * 1000);
  const hours = String(shifted.getUTCHours()).padStart(2, "0");
  const minutes = String(shifted.getUTCMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

export function isAlignedToGrid(epochSeconds) {
  return epochSeconds % (GRID_MIN * 60) === 0;
}

export function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

/** "HH:MM" -> минуты от полуночи, или null. */
export function parseTime(value) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(value || "").trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/** Unix-секунды для московской даты и минуты от полуночи. */
export function moscowEpoch(dateStr, minuteOfDay) {
  const parts = parseDate(dateStr);
  if (!parts) return null;
  return moscowDayStart(parts) + Number(minuteOfDay) * 60;
}

/**
 * Диапазон московских суток для админ-списка.
 * @param {string} [from] YYYY-MM-DD
 * @param {string} [to] YYYY-MM-DD
 * @param {number} [now]
 * @returns {{fromEpoch:number,toEpoch:number,from:string,to:string}|null}
 */
export function dayRange(from, to, now = nowSeconds()) {
  const today = moscowDateOf(now);
  const fromParts = from ? parseDate(from) : today;
  if (!fromParts) return null;
  const toParts = to ? parseDate(to) : addDays(fromParts, 13);
  if (!toParts) return null;
  const fromEpoch = moscowDayStart(fromParts);
  const toEpoch = moscowDayStart(toParts) + DAY_SEC;
  if (toEpoch <= fromEpoch) return null;
  return {
    fromEpoch,
    toEpoch,
    from: dateString(fromParts),
    to: dateString(toParts),
  };
}
