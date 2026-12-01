import { describe, expect, it } from "vitest";
import {
  generateSlots,
  overlaps,
  slotStartsFor,
} from "../../worker/src/lib/slots.js";

const DAY_START = 1_700_000_000;
const minutes = (slots) =>
  slots.map((slot) => Math.round((slot.start - DAY_START) / 60));

describe("slotStartsFor", () => {
  it("занимает визит плюс буфер по 15 минут", () => {
    expect(slotStartsFor(1_000, 30, 15)).toEqual([1_000, 1_900, 2_800]);
  });

  it("корректно считает длинную услугу", () => {
    // 150 мин + 15 буфер = 165 мин = 11 слотов
    expect(slotStartsFor(0, 150, 15)).toHaveLength(11);
  });
});

describe("overlaps", () => {
  it("видит пересечение и не видит стык", () => {
    expect(overlaps(0, 10, 5, 15)).toBe(true);
    expect(overlaps(0, 10, 10, 20)).toBe(false);
    expect(overlaps(10, 20, 0, 10)).toBe(false);
  });
});

describe("generateSlots", () => {
  const base = {
    dayStart: DAY_START,
    openMin: 600,
    closeMin: 660,
    durationMin: 30,
    bufferMin: 15,
    occupied: new Set(),
    timeOff: [],
  };

  it("возвращает сетку с учётом буфера в конце дня", () => {
    // 10:00–11:00, визит 30 + буфер 15: старты 10:00 и 10:15
    expect(minutes(generateSlots(base))).toEqual([600, 615]);
  });

  it("исключает занятый старт", () => {
    const occupied = new Set([DAY_START + 600 * 60]);
    expect(minutes(generateSlots({ ...base, occupied }))).toEqual([615]);
  });

  it("буфер реально блокирует соседние слоты", () => {
    // Запись в 10:00 занимает 10:00, 10:15, 10:30 (30 мин + 15 буфер).
    const occupied = new Set(slotStartsFor(DAY_START + 600 * 60, 30, 15));
    const free = minutes(generateSlots({ ...base, closeMin: 720, occupied }));
    expect(free).not.toContain(615);
    expect(free).not.toContain(630);
    expect(free).toContain(645);
  });

  it("исключает слот, пересекающий time_off", () => {
    const timeOff = [
      { startsAt: DAY_START + 600 * 60, endsAt: DAY_START + 610 * 60 },
    ];
    expect(minutes(generateSlots({ ...base, timeOff }))).toEqual([615]);
  });

  it("возвращает пусто, если окно уже визита", () => {
    expect(generateSlots({ ...base, closeMin: 630 })).toHaveLength(0);
  });
});
