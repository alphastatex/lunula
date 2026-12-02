// LUNULA — Worker-роутер: /api/* -> JSON API, остальное -> статика.
import {
  cancelMyAppointment,
  createAppointment,
  listMyAppointments,
} from "./api/appointments.js";
import {
  getAdminAppointment,
  listAdminAppointments,
  updateAdminAppointmentStatus,
} from "./api/admin/appointments.js";
import { getSession, login, logout } from "./api/admin/auth.js";
import { getAdminReference } from "./api/admin/references.js";
import {
  getTelegramWebhook,
  setTelegramWebhook,
} from "./api/admin/telegram.js";
import {
  createAdminTimeOff,
  deleteAdminTimeOff,
  getAdminSchedule,
  listAdminMasters,
  saveAdminWorkingHours,
} from "./api/admin/schedule.js";
import { listAvailability } from "./api/availability.js";
import { listMasters } from "./api/masters.js";
import { processDueNotifications } from "./api/notifications.js";
import {
  addAppointmentReferences,
  purgeExpiredReferences,
} from "./api/references.js";
import { listServices } from "./api/services.js";
import { handleTelegramUpdate } from "./api/telegram.js";
import { requireAdmin, requireSameOrigin } from "./lib/admin-guard.js";
import { ApiError, errorPayload, toApiError } from "./lib/errors.js";
import {
  adminJson,
  handlePreflight,
  json,
  withAdminHeaders,
  withCors,
} from "./lib/http.js";
import { resolveIdentity } from "./lib/identity.js";
import {
  staticCacheControl,
  staticCandidates,
  staticContentType,
} from "./lib/static-assets.js";
import { renderConfigJs } from "./lib/static-config.js";

export default {
  /**
   * @param {Request} request
   * @param {Record<string, any>} env
   * @param {ExecutionContext} ctx
   */
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "OPTIONS" && path.startsWith("/api/")) {
      return handlePreflight(request, env);
    }

    if (path.startsWith("/api/admin/")) {
      return withCors(await handleAdmin(request, env, url), request, env);
    }

    if (request.method === "GET" && path === "/js/config.js") {
      return serveConfig(env, url);
    }

    if (!path.startsWith("/api/")) {
      return serveStatic(request, env, url);
    }

    try {
      return withCors(await route(request, env, url, ctx), request, env);
    } catch (error) {
      const apiError = toApiError(error);
      return withCors(
        json(errorPayload(apiError), { status: apiError.status }),
        request,
        env,
      );
    }
  },

  /**
   * @param {ScheduledController} controller
   * @param {Record<string, any>} env
   * @param {ExecutionContext} ctx
   */
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(
      Promise.all([processDueNotifications(env), purgeExpiredReferences(env)]),
    );
  },
};

/**
 * @param {Request} request
 * @param {Record<string, any>} env
 * @param {URL} url
 */
async function handleAdmin(request, env, url) {
  try {
    return withAdminHeaders(await routeAdmin(request, env, url));
  } catch (error) {
    console.error("admin route error:", error?.stack || String(error));
    const apiError = toApiError(error);
    return withAdminHeaders(
      adminJson(errorPayload(apiError), {
        status: apiError.status,
        headers: apiError.headers || undefined,
      }),
    );
  }
}

/**
 * @param {Request} request
 * @param {Record<string, any>} env
 * @param {URL} url
 */
async function routeAdmin(request, env, url) {
  const method = request.method;
  const sub = url.pathname.slice("/api/admin".length);

  if (method === "POST" && sub === "/login") {
    const result = await login(env, request);
    return adminJson(result.body, { cookies: result.cookies });
  }

  if (method === "POST" && sub === "/logout") {
    const result = await logout(env, request);
    return adminJson(result.body, { cookies: result.cookies });
  }

  if (method === "GET" && sub === "/session") {
    const result = await getSession(env, request);
    return adminJson(result.body);
  }

  const referenceMatch = /^\/references\/([A-Za-z0-9-]+)$/.exec(sub);
  if (method === "GET" && referenceMatch) {
    await requireAdmin(request, env);
    return getAdminReference(env, referenceMatch[1]);
  }

  if (method === "GET" && sub === "/appointments") {
    await requireAdmin(request, env);
    return adminJson(await listAdminAppointments(env, url.searchParams));
  }

  const appointmentMatch = /^\/appointments\/([A-Za-z0-9-]+)$/.exec(sub);
  if (method === "GET" && appointmentMatch) {
    await requireAdmin(request, env);
    return adminJson(await getAdminAppointment(env, appointmentMatch[1]));
  }
  if (method === "PATCH" && appointmentMatch) {
    requireSameOrigin(request, env);
    await requireAdmin(request, env);
    return adminJson(
      await updateAdminAppointmentStatus(env, request, appointmentMatch[1]),
    );
  }

  if (method === "GET" && sub === "/telegram/webhook") {
    await requireAdmin(request, env);
    return adminJson((await getTelegramWebhook(env)).body);
  }
  if (method === "POST" && sub === "/telegram/webhook") {
    requireSameOrigin(request, env);
    await requireAdmin(request, env);
    return adminJson((await setTelegramWebhook(env, request)).body);
  }

  if (method === "GET" && sub === "/masters") {
    await requireAdmin(request, env);
    return adminJson(await listAdminMasters(env));
  }

  if (method === "GET" && sub === "/schedule") {
    await requireAdmin(request, env);
    const master = (url.searchParams.get("master") || "").trim();
    if (!master) throw new ApiError("VALIDATION", "Выберите мастера.");
    return adminJson(await getAdminSchedule(env, master));
  }

  const hoursMatch = /^\/working-hours\/([A-Za-z0-9-]+)$/.exec(sub);
  if (method === "PUT" && hoursMatch) {
    requireSameOrigin(request, env);
    await requireAdmin(request, env);
    return adminJson(
      await saveAdminWorkingHours(env, hoursMatch[1], request),
    );
  }

  if (method === "POST" && sub === "/time-off") {
    requireSameOrigin(request, env);
    await requireAdmin(request, env);
    const result = await createAdminTimeOff(env, request);
    return adminJson(result.body, { status: result.status });
  }

  const timeOffMatch = /^\/time-off\/(\d+)$/.exec(sub);
  if (method === "DELETE" && timeOffMatch) {
    requireSameOrigin(request, env);
    await requireAdmin(request, env);
    return adminJson(await deleteAdminTimeOff(env, Number(timeOffMatch[1])));
  }

  throw new ApiError("NOT_FOUND", "Не найдено.");
}

/**
 * @param {Request} request
 * @param {Record<string, any>} env
 * @param {URL} url
 * @param {ExecutionContext} ctx
 */
async function route(request, env, url, ctx) {
  const method = request.method;
  const sub = url.pathname.slice(4); // убрать "/api"

  if (method === "GET" && sub === "/health") {
    return json({ ok: true });
  }

  if (method === "GET" && sub === "/services") {
    return json(await listServices(env));
  }

  if (method === "GET" && sub === "/masters") {
    return json(await listMasters(env, url.searchParams.get("service") || ""));
  }

  if (method === "GET" && sub === "/availability") {
    return json(await listAvailability(env, url.searchParams));
  }

  if (method === "POST" && sub === "/telegram/webhook") {
    const result = await handleTelegramUpdate(env, request);
    return json({ ok: result.ok }, { status: result.status ?? 200 });
  }

  if (method === "GET" && sub === "/appointments/me") {
    const identity = await requireTelegramIdentity(request, env);
    return json(await listMyAppointments(env, identity));
  }

  const referencesMatch =
    /^\/appointments\/([A-Za-z0-9-]+)\/references$/.exec(sub);
  if (method === "POST" && referencesMatch) {
    const identity = await resolveIdentity(request, env);
    if (!identity.ok) {
      throw new ApiError("UNAUTHORIZED", identity.message);
    }
    const result = await addAppointmentReferences(
      env,
      identity,
      referencesMatch[1],
      request,
      ctx,
    );
    return json(result.body, { status: result.status });
  }

  const cancelMatch = /^\/appointments\/([A-Za-z0-9-]+)\/cancel$/.exec(sub);
  if (method === "POST" && cancelMatch) {
    const identity = await requireTelegramIdentity(request, env);
    return json(await cancelMyAppointment(env, identity, cancelMatch[1]));
  }

  if (method === "POST" && sub === "/appointments") {
    const identity = await resolveIdentity(request, env);
    if (!identity.ok) {
      throw new ApiError("UNAUTHORIZED", identity.message);
    }
    const result = await createAppointment(env, request, identity, ctx);
    return json(result.body, { status: result.status });
  }

  throw new ApiError("NOT_FOUND", "Не найдено.");
}

/**
 * @param {Request} request
 * @param {Record<string, any>} env
 */
async function requireTelegramIdentity(request, env) {
  const identity = await resolveIdentity(request, env);
  if (!identity.ok) {
    throw new ApiError("UNAUTHORIZED", identity.message);
  }
  if (identity.source !== "telegram") {
    throw new ApiError("UNAUTHORIZED", "Откройте записи внутри Telegram.");
  }
  return identity;
}

/**
 * @param {Record<string, any>} env
 * @param {URL} url
 */
function serveConfig(env, url) {
  return new Response(
    renderConfigJs({
      origin: url.origin,
      turnstileSiteKey: env.TURNSTILE_SITE_KEY || "",
    }),
    {
      headers: {
        "content-type": "text/javascript; charset=utf-8",
        "cache-control": "no-store",
      },
    },
  );
}

// Статика живёт в KV: Workers Assets в этом проекте отдавал часть файлов
// с таймаутом. API и cookie остаются на домене Worker (same-origin).
/**
 * @param {Request} request
 * @param {Record<string, any>} env
 * @param {URL} url
 */
async function serveStatic(request, env, url) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method Not Allowed", { status: 405, headers: {
      allow: "GET, HEAD",
    } });
  }
  // Основной путь (как в рабочем деплое): статика из web/ через Workers Assets.
  if (env.ASSETS && typeof env.ASSETS.fetch === "function") {
    return env.ASSETS.fetch(request);
  }

  // Бэкап: KV, если ассеты недоступны.
  if (env.STATIC_KV) {
    for (const key of staticCandidates(url.pathname)) {
      const value = await env.STATIC_KV.get(key, { type: "stream" });
      if (!value) continue;

      const headers = new Headers({
        "content-type": staticContentType(key),
        "cache-control": `${staticCacheControl(key)}, no-transform`,
      });
      return new Response(request.method === "HEAD" ? null : value, {
        status: 200,
        headers,
      });
    }
  }

  return new Response("Not Found", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
