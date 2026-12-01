// LUNULA — Cloudflare Turnstile: ленивая загрузка виджета.
// Скрипт подключается только если site key задан при сборке (не обязателен локально).
import { TURNSTILE_SITE_KEY } from "../config.js";

const SCRIPT_URL =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

let widgetId = null;

export function turnstileEnabled() {
  return Boolean(TURNSTILE_SITE_KEY);
}

/**
 * @param {HTMLElement} container
 * @returns {Promise<void>}
 */
export async function mountTurnstile(container) {
  if (!TURNSTILE_SITE_KEY || widgetId != null) return;
  await loadScript();
  const api = /** @type {any} */ (globalThis).turnstile;
  if (!api) return;
  widgetId = api.render(container, {
    sitekey: TURNSTILE_SITE_KEY,
    theme: "light",
    size: "flexible",
  });
}

export function turnstileToken() {
  const api = /** @type {any} */ (globalThis).turnstile;
  if (!TURNSTILE_SITE_KEY || !api || widgetId == null) return "";
  return api.getResponse(widgetId) || "";
}

export function resetTurnstile() {
  const api = /** @type {any} */ (globalThis).turnstile;
  if (api && widgetId != null) api.reset(widgetId);
}

function loadScript() {
  return new Promise((resolve, reject) => {
    if (/** @type {any} */ (globalThis).turnstile) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("turnstile-load-failed"));
    document.head.append(script);
  });
}
