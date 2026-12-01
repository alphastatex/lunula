// LUNULA — чистый движок слотов. Без D1: принимает занятость и график.
import { GRID_MIN } from "./time.js";

/**
 * @typedef {{ startsAt:number, endsAt:number }} TimeOff
 */

/**
 * Все 15-минутные старты, которые занимает визит (включая буфер).
 * @param {number} startEpoch
 * @param {number} durationMin
 * @param {number} bufferMin
 * @param {number} [grid]
 * @returns {number[]}
 */
export function slotStartsFor(startEpoch, durationMin, bufferMin, grid = GRID_MIN) {
  const totalMin = durationMin + bufferMin;
  const count = Math.ceil(totalMin / grid);
  /** @type {number[]} */
  const starts = [];
  for (let i = 0; i < count; i += 1) {
    starts.push(startEpoch + i * grid * 60);
  }
  return starts;
}

/**
 * @param {number} aStart @param {number} aEnd
 * @param {number} bStart @param {number} bEnd
 */
export function overlaps(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && bStart < aEnd;
}

/**
 * Свободные старты за день.
 * @param {{
 *   dayStart:number,
 *   openMin:number,
 *   closeMin:number,
 *   durationMin:number,
 *   bufferMin:number,
 *   occupied:Set<number>,
 *   timeOff:TimeOff[],
 *   grid?:number
 * }} params
 * @returns {Array<{start:number, end:number}>}
 */
export function generateSlots(params) {
  const {
    dayStart,
    openMin,
    closeMin,
    durationMin,
    bufferMin,
    occupied,
    timeOff,
    grid = GRID_MIN,
  } = params;

  const totalMin = durationMin + bufferMin;
  const lastStartMin = closeMin - totalMin;
  /** @type {Array<{start:number, end:number}>} */
  const slots = [];

  for (let minute = openMin; minute <= lastStartMin; minute += grid) {
    const start = dayStart + minute * 60;
    const endWithBuffer = start + totalMin * 60;

    const starts = slotStartsFor(start, durationMin, bufferMin, grid);
    if (starts.some((slotStart) => occupied.has(slotStart))) continue;

    if (
      timeOff.some((block) =>
        overlaps(start, endWithBuffer, block.startsAt, block.endsAt),
      )
    ) {
      continue;
    }

    slots.push({ start, end: start + durationMin * 60 });
  }

  return slots;
}
