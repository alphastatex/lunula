import { describe, expect, it } from "vitest";
import {
  evaluateTransition,
  isAppointmentStatus,
  isTransitionAllowed,
} from "../../worker/src/lib/appointment-status.js";

const NOW = 1_800_000_000;

describe("appointment status transitions", () => {
  it("распознаёт только известные статусы", () => {
    expect(isAppointmentStatus("pending")).toBe(true);
    expect(isAppointmentStatus("no_show")).toBe(true);
    expect(isAppointmentStatus("done")).toBe(false);
    expect(isAppointmentStatus(null)).toBe(false);
  });

  it("разрешает переходы pending -> confirmed/cancelled", () => {
    expect(isTransitionAllowed("pending", "confirmed")).toBe(true);
    expect(isTransitionAllowed("pending", "cancelled")).toBe(true);
    expect(isTransitionAllowed("pending", "completed")).toBe(false);
    expect(isTransitionAllowed("pending", "no_show")).toBe(false);
  });

  it("запрещает переходы из терминальных статусов", () => {
    for (const from of ["cancelled", "completed", "no_show"]) {
      for (const to of ["pending", "confirmed", "cancelled"]) {
        expect(isTransitionAllowed(from, to)).toBe(false);
      }
    }
  });

  it("no_show и completed — только после начала визита", () => {
    expect(
      evaluateTransition({
        from: "confirmed",
        to: "completed",
        slotStart: NOW + 60,
        now: NOW,
      }),
    ).toEqual({ ok: false, reason: "too-early" });

    expect(
      evaluateTransition({
        from: "confirmed",
        to: "completed",
        slotStart: NOW - 60,
        now: NOW,
      }),
    ).toEqual({ ok: true, noop: false });

    expect(
      evaluateTransition({
        from: "confirmed",
        to: "no_show",
        slotStart: NOW - 60,
        now: NOW,
      }),
    ).toEqual({ ok: true, noop: false });
  });

  it("повтор того же статуса — идемпотентный no-op", () => {
    expect(
      evaluateTransition({
        from: "confirmed",
        to: "confirmed",
        slotStart: NOW,
        now: NOW,
      }),
    ).toEqual({ ok: true, noop: true });
  });

  it("невалидный переход и неизвестный статус отклоняются", () => {
    expect(
      evaluateTransition({
        from: "pending",
        to: "completed",
        slotStart: NOW,
        now: NOW,
      }),
    ).toEqual({ ok: false, reason: "transition" });

    expect(
      evaluateTransition({
        from: "pending",
        to: "done",
        slotStart: NOW,
        now: NOW,
      }),
    ).toEqual({ ok: false, reason: "unknown-status" });
  });
});
