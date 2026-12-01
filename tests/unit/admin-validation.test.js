import { describe, expect, it } from "vitest";
import {
  validateTimeOff,
  validateWorkingHours,
} from "../../worker/src/lib/schedule-validation.js";

const NOW = 1_800_000_000;

function week(overrides = {}) {
  return Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    startMin: 600,
    endMin: 1260,
    active: weekday > 0,
    ...(overrides[weekday] || {}),
  }));
}

function expectValidation(fn) {
  try {
    fn();
  } catch (error) {
    expect(error.code).toBe("VALIDATION");
    return;
  }
  throw new Error("expected VALIDATION error");
}

describe("validateWorkingHours", () => {
  it("принимает 7 дней и сортирует по weekday", () => {
    const days = validateWorkingHours(week().reverse());
    expect(days).toHaveLength(7);
    expect(days.map((day) => day.weekday)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(days[1].active).toBe(1);
    expect(days[0].active).toBe(0);
  });

  it("требует ровно 7 уникальных дней", () => {
    expectValidation(() => validateWorkingHours(week().slice(0, 6)));
    const duplicate = week();
    duplicate[6].weekday = 5;
    expectValidation(() => validateWorkingHours(duplicate));
  });

  it("проверяет границы и кратность 15 минутам", () => {
    expectValidation(() =>
      validateWorkingHours(week({ 1: { endMin: 600 } })),
    );
    expectValidation(() =>
      validateWorkingHours(week({ 1: { startMin: 605 } })),
    );
    expectValidation(() =>
      validateWorkingHours(week({ 1: { endMin: 1500 } })),
    );
    expectValidation(() => validateWorkingHours(week({ 1: { active: "yes" } })));
  });
});

describe("validateTimeOff", () => {
  it("принимает корректную блокировку и обрезает reason", () => {
    const result = validateTimeOff(
      {
        startsAt: NOW + 3600,
        endsAt: NOW + 7200,
        reason: "  отпуск  ",
      },
      NOW,
    );
    expect(result).toEqual({
      startsAt: NOW + 3600,
      endsAt: NOW + 7200,
      reason: "отпуск",
    });

    const long = validateTimeOff(
      {
        startsAt: NOW + 3600,
        endsAt: NOW + 7200,
        reason: "x".repeat(300),
      },
      NOW,
    );
    expect(long.reason).toHaveLength(200);
  });

  it("отклоняет неверные границы, прошлое и > 90 дней", () => {
    expectValidation(() =>
      validateTimeOff({ startsAt: NOW + 1, endsAt: NOW + 2 }, NOW),
    );
    expectValidation(() =>
      validateTimeOff({ startsAt: NOW + 7200, endsAt: NOW + 3600 }, NOW),
    );
    expectValidation(() =>
      validateTimeOff({ startsAt: NOW - 7200, endsAt: NOW - 3600 }, NOW),
    );
    expectValidation(() =>
      validateTimeOff(
        { startsAt: NOW + 3600, endsAt: NOW + 3600 + 91 * 86400 },
        NOW,
      ),
    );
  });
});
