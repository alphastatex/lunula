// LUNULA — API-клиент админки. UI живёт на Pages, API — на Worker,
// поэтому cookie уходит cross-origin с credentials: "include".

import { API_BASE } from "../config.js";

export class AdminApiError extends Error {
  /**
   * @param {string} message
   * @param {string} code
   * @param {number} status
   */
  constructor(message, code = "INTERNAL", status = 0) {
    super(message);
    this.name = "AdminApiError";
    this.code = code;
    this.status = status;
  }
}

/**
 * @param {string} path
 * @param {{ method?: string, query?: Record<string, string>, body?: unknown }} [options]
 */
async function request(path, options = {}) {
  const url = new URL(`${API_BASE}/admin${path}`);
  if (options.query) {
    for (const [key, value] of Object.entries(options.query)) {
      if (value != null && value !== "") url.searchParams.set(key, value);
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  let response;
  try {
    response = await fetch(url, {
      method: options.method || "GET",
      credentials: "include",
      signal: controller.signal,
      headers: options.body ? { "content-type": "application/json" } : undefined,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new AdminApiError("Нет связи с сервером. Проверьте интернет.", "NETWORK");
  } finally {
    clearTimeout(timer);
  }

  const text = await response.text();
  /** @type {any} */
  let payload = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const error = payload?.error ?? {};
    throw new AdminApiError(
      error.message || "Не получилось. Попробуйте ещё раз.",
      error.code || "INTERNAL",
      response.status,
    );
  }
  return payload;
}

/**
 * @param {string} username
 * @param {string} password
 */
export function login(username, password) {
  return request("/login", {
    method: "POST",
    body: { username, password },
  });
}

export function logout() {
  return request("/logout", { method: "POST" });
}

export function getSession() {
  return request("/session");
}

/** @param {{ from:string, to:string, master:string, status:string }} query */
export function getAppointments(query) {
  return request("/appointments", { query });
}

/**
 * @param {string} id
 * @param {string} status
 */
export function updateAppointmentStatus(id, status) {
  return request(`/appointments/${id}`, {
    method: "PATCH",
    body: { status },
  });
}

export function getMasters() {
  return request("/masters");
}

/** @param {string} master */
export function getSchedule(master) {
  return request("/schedule", { query: { master } });
}

/**
 * @param {string} master
 * @param {Array<{ weekday:number, startMin:number, endMin:number, active:boolean }>} days
 */
export function saveWorkingHours(master, days) {
  return request(`/working-hours/${master}`, {
    method: "PUT",
    body: { days },
  });
}

/** @param {{ master:string, startsAt:number, endsAt:number, reason:string }} payload */
export function createTimeOff(payload) {
  return request("/time-off", { method: "POST", body: payload });
}

/** @param {number} id */
export function deleteTimeOff(id) {
  return request(`/time-off/${id}`, { method: "DELETE" });
}
