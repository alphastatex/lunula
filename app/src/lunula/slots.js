// LUNULA — чистый движок слотов. Без хранилища: принимает занятость и график.
// Сетка 15 мин, буфер прибавляется к длительности визита.
import { GRID_MIN } from "./time.js";

/** Все 15-минутные старты, которые занимает визит (включая буфер). */
export function slotStartsFor(startEpoch, durationMin, bufferMin, grid = GRID_MIN) {
  const totalMin = durationMin + bufferMin;
  const count = Math.ceil(totalMin / grid);
  const starts = [];
  for (let i = 0; i < count; i += 1) {
    starts.push(startEpoch + i * grid * 60);
  }
  return starts;
}

export function overlaps(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && bStart < aEnd;
}

/**
 * Свободные старты за день.
 * @param {{
 *   dayStart:number, openMin:number, closeMin:number,
 *   durationMin:number, bufferMin:number,
 *   occupied:Set<number>,
 *   timeOff:Array<{startsAt:number, endsAt:number}>,
 *   now?:number, grid?:number
 * }} params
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
    now = 0,
    grid = GRID_MIN,
  } = params;

  const totalMin = durationMin + bufferMin;
  const lastStartMin = closeMin - totalMin;
  const slots = [];

  for (let minute = openMin; minute <= lastStartMin; minute += grid) {
    const start = dayStart + minute * 60;
    if (start < now) continue;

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
