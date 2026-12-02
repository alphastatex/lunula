// LUNULA — API-клиент Mini App. Сервер — источник истины.
import { API_BASE } from "../config.js";

export class ApiError extends Error {
  /**
   * @param {string} message
   * @param {string} code
   * @param {number} status
   */
  constructor(message, code = "INTERNAL", status = 0) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }
}

/**
 * @param {string} path
 * @param {RequestInit & { query?: Record<string, string> }} [options]
 */
async function request(path, options = {}) {
  const { query, ...init } = options;
  const url = new URL(`${API_BASE}${path}`);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value != null && value !== "") url.searchParams.set(key, value);
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  let response;
  try {
    response = await fetch(url, {
      ...init,
      signal: init.signal || controller.signal,
      headers: {
        "content-type": "application/json",
        ...(init.headers || {}),
      },
    });
  } catch {
    throw new ApiError("Нет связи со студией. Проверьте интернет.", "NETWORK");
  } finally {
    clearTimeout(timer);
  }

  return parseResponse(response);
}

/** @param {Response} response */
async function parseResponse(response) {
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
    throw new ApiError(
      error.message || "Не получилось. Попробуйте ещё раз.",
      error.code || "INTERNAL",
      response.status,
    );
  }
  return payload;
}

/** @returns {Promise<Array<{id:number,slug:string,name:string,durationMin:number,priceRub:number,bufferMin:number}>>} */
export function getServices() {
  return request("/services");
}

/**
 * @param {string} service
 * @returns {Promise<Array<{id:number,slug:string,name:string}>>}
 */
export function getMasters(service) {
  return request("/masters", { query: { service } });
}

/**
 * @param {{ master: string, service: string, date: string }} params
 * @returns {Promise<{ date: string, slots: Array<{ start: number, label: string }> }>}
 */
export function getAvailability({ master, service, date }) {
  return request("/availability", { query: { master, service, date } });
}

/**
 * @param {{
 *   master: string, service: string, slotStart: number,
 *   name: string, phone: string, comment?: string, designId?: number|null
 * }} payload
 * @param {string} idempotencyKey
 * @param {string} [turnstileToken]
 * @returns {Promise<{ appointment: { id: string, code: string, slotStart: number, status: string } }>}
 */
export function createAppointment(payload, idempotencyKey, turnstileToken = "") {
  return request("/appointments", {
    method: "POST",
    headers: {
      "X-Idempotency-Key": idempotencyKey,
      "X-Telegram-Init-Data": getInitData(),
      ...(turnstileToken ? { "X-Turnstile-Token": turnstileToken } : {}),
    },
    body: JSON.stringify(payload),
  });
}

/**
 * Один файл за запрос: так ретрай не создаёт дубль.
 * @param {string} appointmentId
 * @param {Blob} blob
 * @param {string} idempotencyKey
 */
export async function uploadReference(
  appointmentId,
  blob,
  idempotencyKey,
) {
  const form = new FormData();
  form.append("files", blob, "reference.jpg");
  const url = new URL(`${API_BASE}/appointments/${appointmentId}/references`);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "X-Telegram-Init-Data": getInitData(),
        "X-Idempotency-Key": idempotencyKey,
      },
      body: form,
    });
  } catch {
    throw new ApiError("Нет связи со студией. Проверьте интернет.", "NETWORK");
  } finally {
    clearTimeout(timer);
  }
  return parseResponse(response);
}

/** @returns {Promise<{ appointments: Array<any> }>} */
export function getMyAppointments() {
  return request("/appointments/me", {
    headers: { "X-Telegram-Init-Data": getInitData() },
  });
}

/**
 * @param {string} id
 * @returns {Promise<{ ok: boolean, status: string }>}
 */
export function cancelAppointment(id) {
  return request(`/appointments/${id}/cancel`, {
    method: "POST",
    headers: { "X-Telegram-Init-Data": getInitData() },
  });
}

/** initData из Telegram WebApp; пусто вне Telegram. */
export function getInitData() {
  const telegram = /** @type {any} */ (globalThis).Telegram;
  return telegram?.WebApp?.initData ?? "";
}

/** Простой UUID с fallback для старых webview. */
export function makeIdempotencyKey() {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj?.randomUUID) return cryptoObj.randomUUID();
  return `k-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
