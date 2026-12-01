import { describe, expect, it } from "vitest";
import {
  buildReminders,
  formatAppointmentDate,
  reminderKeyboard,
  reminderText,
} from "../../worker/src/lib/reminders.js";
import { slotLabel } from "../../worker/src/lib/time.js";

const HOUR = 3600;
const DAY = 24 * HOUR;

// 2026-12-02 10:00 Europe/Moscow == 2026-12-02 07:00 UTC
const SLOT = Date.UTC(2026, 11, 2, 7, 0, 0) / 1000;

describe("buildReminders", () => {
  it("создаёт оба напоминания для далёкой записи", () => {
    const now = SLOT - 3 * DAY;
    expect(buildReminders(SLOT, now)).toEqual([
      { kind: "remind24", scheduledAt: SLOT - DAY },
      { kind: "remind2", scheduledAt: SLOT - 2 * HOUR },
    ]);
  });

  it("пропускает 24ч, если до визита меньше суток", () => {
    const now = SLOT - 10 * HOUR;
    expect(buildReminders(SLOT, now)).toEqual([
      { kind: "remind2", scheduledAt: SLOT - 2 * HOUR },
    ]);
  });

  it("не создаёт напоминаний для близкой записи", () => {
    const now = SLOT - HOUR;
    expect(buildReminders(SLOT, now)).toEqual([]);
  });
});

describe("тексты", () => {
  it("форматирует дату и время в Москве", () => {
    expect(formatAppointmentDate(SLOT)).toBe("2 декабря");
    expect(slotLabel(SLOT)).toBe("10:00");
  });

  it("собирает текст напоминания", () => {
    const text = reminderText({
      kind: "remind2",
      code: "ABCD1234",
      slotStart: SLOT,
      serviceName: "Маникюр + гель-лак",
      masterName: "Аня",
    });
    expect(text).toContain("Через 2 часа визит в LUNULA");
    expect(text).toContain("2 декабря, 10:00");
    expect(text).toContain("Маникюр + гель-лак · Аня");
    expect(text).toContain("Код: ABCD1234");
  });

  it("кладёт в клавиатуру подтверждение и отмену", () => {
    const keyboard = reminderKeyboard("appt-1");
    expect(keyboard.inline_keyboard[0]).toEqual([
      { text: "Подтвердить", callback_data: "confirm:appt-1" },
      { text: "Отменить", callback_data: "cancel:appt-1" },
    ]);
  });
});
