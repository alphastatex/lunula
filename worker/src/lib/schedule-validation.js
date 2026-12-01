// LUNULA — серверная валидация графика и блокировок.
import { ApiError } from "./errors.js";
import { GRID_MIN } from "./time.js";

const DAY_SEC = 24 * 60 * 60;
const MAX_TIME_OFF_SEC = 90 * DAY_SEC;

/**
 * @param {unknown} value
 * @param {string} field
 * @returns {number}
 */
function asInt(value, field) {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new ApiError("VALIDATION", `Поле «${field}» должно быть целым числом.`);
  }
  return value;
}

/**
 * @param {unknown} value
 * @returns {0|1}
 */
function asActive(value) {
  if (value === true || value === 1) return 1;
  if (value === false || value === 0) return 0;
  throw new ApiError("VALIDATION", "Поле «active» должно быть boolean.");
}

/**
 * Ровно 7 дней, по одному на weekday 0–6.
 * @param {unknown} value
 * @returns {Array<{ weekday:number, startMin:number, endMin:number, active:0|1 }>}
 */
export function validateWorkingHours(value) {
  if (!Array.isArray(value) || value.length !== 7) {
    throw new ApiError("VALIDATION", "График должен содержать 7 дней.");
  }

  const seen = new Set();
  const days = value.map((raw) => {
    if (!raw || typeof raw !== "object") {
      throw new ApiError("VALIDATION", "Некорректный день графика.");
    }
    const day = /** @type {Record<string, any>} */ (raw);
    const weekday = asInt(day.weekday, "weekday");
    if (weekday < 0 || weekday > 6) {
      throw new ApiError("VALIDATION", "weekday должен быть 0–6.");
    }
    if (seen.has(weekday)) {
      throw new ApiError("VALIDATION", "Дни недели не должны повторяться.");
    }
    seen.add(weekday);

    const startMin = asInt(day.startMin, "startMin");
    const endMin = asInt(day.endMin, "endMin");
    const step = GRID_MIN;
    if (startMin < 0 || endMin > 1440 || endMin <= startMin) {
      throw new ApiError("VALIDATION", "Проверьте начало и конец дня.");
    }
    if (startMin % step !== 0 || endMin % step !== 0) {
      throw new ApiError("VALIDATION", "Время должно быть кратно 15 минутам.");
    }

    return { weekday, startMin, endMin, active: asActive(day.active) };
  });

  if (seen.size !== 7) {
    throw new ApiError("VALIDATION", "Нужны все 7 дней недели.");
  }
  return days.sort((a, b) => a.weekday - b.weekday);
}

/**
 * @param {unknown} value
 * @param {number} now
 * @returns {{ startsAt:number, endsAt:number, reason:string|null }}
 */
export function validateTimeOff(value, now) {
  if (!value || typeof value !== "object") {
    throw new ApiError("VALIDATION", "Некорректные данные блокировки.");
  }
  const input = /** @type {Record<string, any>} */ (value);
  const startsAt = asInt(input.startsAt, "startsAt");
  const endsAt = asInt(input.endsAt, "endsAt");
  const step = GRID_MIN * 60;

  if (startsAt % step !== 0 || endsAt % step !== 0) {
    throw new ApiError("VALIDATION", "Время должно быть кратно 15 минутам.");
  }
  if (endsAt <= startsAt) {
    throw new ApiError("VALIDATION", "Конец блокировки должен быть позже начала.");
  }
  if (endsAt <= now) {
    throw new ApiError("VALIDATION", "Блокировка уже закончилась.");
  }
  if (endsAt - startsAt > MAX_TIME_OFF_SEC) {
    throw new ApiError("VALIDATION", "Блокировка не может быть дольше 90 дней.");
  }

  const rawReason = input.reason == null ? "" : String(input.reason).trim();
  return {
    startsAt,
    endsAt,
    reason: rawReason ? rawReason.slice(0, 200) : null,
  };
}
