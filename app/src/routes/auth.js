import {
  safeEqual,
  signSession,
  verifyPassword,
  verifySession,
} from "../auth.js";
import {
  clearSessionCookie,
  readCookie,
  sessionCookie,
} from "../cookies.js";

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const SESSION_TTL_SECONDS = SESSION_TTL_MS / 1000;

export function registerAuthRoutes(app, { config }) {
  app.post("/api/auth/login", async (request, reply) => {
    if (!config.adminLogin || !config.adminPasswordHash) {
      return reply
        .code(503)
        .send({ ok: false, error: "admin credentials are not configured" });
    }

    const body = request.body || {};
    const login = String(body.login || "");
    const password = String(body.password || "");

    const loginOk = safeEqual(login, config.adminLogin);
    const passwordOk = verifyPassword(password, config.adminPasswordHash);

    if (!loginOk || !passwordOk) {
      return reply.code(401).send({ ok: false, error: "invalid credentials" });
    }

    const token = signSession(config.sessionSecret, { sub: config.adminLogin }, SESSION_TTL_MS);
    reply.header(
      "set-cookie",
      sessionCookie(token, SESSION_TTL_SECONDS, config.cookieSecure)
    );
    return { ok: true, login: config.adminLogin };
  });

  app.post("/api/auth/logout", async (_request, reply) => {
    reply.header("set-cookie", clearSessionCookie(config.cookieSecure));
    return { ok: true };
  });

  app.get("/api/auth/me", async (request, reply) => {
    const session = verifySession(config.sessionSecret, readCookie(request, "sid"));
    if (!session) {
      return reply.code(401).send({ ok: false, error: "unauthorized" });
    }
    return { ok: true, login: session.sub };
  });
}
