import path from "node:path";
import { fileURLToPath } from "node:url";
import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import { loadConfig } from "./config.js";
import { readCookie } from "./cookies.js";
import { verifySession } from "./auth.js";
import { createMemoryRepository } from "./repository/memory.js";
import { createTelegramClient } from "./telegram.js";
import { registerAuthRoutes } from "./routes/auth.js";
import { registerTelegramRoutes } from "./routes/telegram.js";
import { registerLeadRoutes } from "./routes/leads.js";
import { registerPublicRoutes } from "./routes/public.js";
import { registerBookingRoutes } from "./routes/booking.js";

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "public");

export function buildApp(options = {}) {
  const config = options.config || loadConfig();
  const repository = options.repository || createMemoryRepository();
  const telegram = options.telegram || createTelegramClient(config);

  const app = Fastify({
    logger: options.logger === undefined ? true : options.logger,
  });

  app.setErrorHandler((error, request, reply) => {
    if (error && error.message === "repository is not initialized") {
      return reply.code(503).send({ ok: false, error: "repository starting" });
    }
    request.log.error({ err: error }, "request failed");
    const status = error && error.statusCode >= 400 && error.statusCode < 600 ? error.statusCode : 500;
    return reply
      .code(status)
      .send({ ok: false, error: status === 500 ? "internal error" : error.message });
  });

  const allowedOrigins = new Set(config.publicOrigins || []);

  app.addHook("onRequest", async (request, reply) => {
    const origin = request.headers.origin;
    if (!origin || !allowedOrigins.has(origin)) return;
    reply.header("access-control-allow-origin", origin);
    reply.header("vary", "Origin");
    reply.header("access-control-allow-methods", "GET,POST,PUT,OPTIONS");
    reply.header(
      "access-control-allow-headers",
      "content-type,x-idempotency-key,x-telegram-init-data",
    );
    if (request.method === "OPTIONS") {
      return reply.code(204).send();
    }
  });

  app.addHook("onRequest", async (request, reply) => {
    if (!request.url.startsWith("/api/")) return;
    if (
      request.url.startsWith("/api/auth/login") ||
      request.url.startsWith("/api/auth/logout") ||
      request.url.startsWith("/api/public/") ||
      request.url.startsWith("/api/services") ||
      request.url.startsWith("/api/masters") ||
      request.url.startsWith("/api/availability") ||
      request.url.startsWith("/api/appointments")
    ) {
      return;
    }

    const session = verifySession(config.sessionSecret, readCookie(request, "sid"));
    if (session) return;

    const header = request.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (config.adminToken && token === config.adminToken) return;

    return reply.code(401).send({ ok: false, error: "unauthorized" });
  });

  app.register(fastifyStatic, { root: publicDir, prefix: "/admin/" });
  app.register(fastifyStatic, {
    root: path.join(publicDir, "mini-app"),
    prefix: "/mini-app/",
    decorateReply: false,
  });
  app.register(fastifyStatic, {
    root: path.join(publicDir, "assets"),
    prefix: "/assets/",
    decorateReply: false,
  });

  app.get("/health", async () => {
    const state = options.state || {};
    return {
      ok: !state.dbError && (config.repository !== "ydb" || state.ydbReady === true),
      repository: config.repository,
      ydbReady: state.ydbReady === true,
      dbError: state.dbError || undefined,
    };
  });

  app.get("/", async (_request, reply) => reply.redirect("/admin/"));

  registerAuthRoutes(app, { config });
  registerTelegramRoutes(app, { config, repository, telegram });
  registerPublicRoutes(app, { config, repository, telegram });
  registerLeadRoutes(app, { repository });
  registerBookingRoutes(app, { config, repository, telegram, log: app.log });

  return app;
}
