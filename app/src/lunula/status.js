// LUNULA — допустимые переходы статуса записи (серверная истина).

export const APPOINTMENT_STATUSES = [
  "pending",
  "confirmed",
  "completed",
  "cancelled",
  "no_show",
];

export const STATUS_TRANSITIONS = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["completed", "no_show", "cancelled"],
  completed: [],
  cancelled: [],
  no_show: [],
};

export function isAppointmentStatus(value) {
  return typeof value === "string" && APPOINTMENT_STATUSES.includes(value);
}

export function isTransitionAllowed(from, to) {
  if (!isAppointmentStatus(from) || !isAppointmentStatus(to)) return false;
  return STATUS_TRANSITIONS[from].includes(to);
}

export function evaluateTransition({ from, to, slotStart, now }) {
  if (!isAppointmentStatus(to)) return { ok: false, reason: "unknown-status" };
  if (from === to) return { ok: true, noop: true };
  if (!isTransitionAllowed(from, to)) return { ok: false, reason: "transition" };
  if ((to === "completed" || to === "no_show") && Number(slotStart) > now) {
    return { ok: false, reason: "too-early" };
  }
  return { ok: true, noop: false };
}
