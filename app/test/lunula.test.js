import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { buildApp } from "../src/app.js";
import { hashPassword } from "../src/auth.js";
import { createMemoryRepository } from "../src/repository/memory.js";
import { seedRepository } from "../src/lunula/seed.js";
import { buildReminders } from "../src/lunula/reminders.js";
import {
  addDays,
  dateString,
  moscowDateOf,
  moscowDayStart,
  nowSeconds,
  weekdayOf,
} from "../src/lunula/time.js";

const config = {
  port: 0,
  telegramBaseUrl: "",
  telegramBotToken: "",
  telegramChatId: "",
  miniAppUrl: "https://app.example/mini-app/",
  webhookSecret: "test-secret",
  allowedUserIds: [],
  adminToken: "admin-token",
  adminLogin: "admin",
  adminPasswordHash: hashPassword("secret"),
  sessionSecret: "test-session-secret",
  cookieSecure: false,
  repository: "memory",
  remindersIntervalMs: 0,
};

const telegramStub = {
  sent: [],
  sendMessage: async (...args) => {
    telegramStub.sent.push(args);
    return {};
  },
  answerCallbackQuery: async () => ({}),
  clearKeyboard: async () => ({}),
  getMe: async () => ({}),
};

function makeApp(overrides = {}) {
  const repository = createMemoryRepository();
  seedRepository(repository);
  return {
    app: buildApp({ config: { ...config, ...overrides }, repository, telegram: telegramStub, logger: false }),
    repository,
  };
}

function signInitData(fields, botToken) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(fields)) {
    params.set(key, typeof value === "string" ? value : JSON.stringify(value));
  }
  const entries = [...params.entries()].sort((a, b) =>
    a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0,
  );
  const dataCheckString = entries.map(([key, value]) => `${key}=${value}`).join("\n");
  const secretKey = createHmac("sha256", "WebAppData").update(botToken).digest();
  const hash = createHmac("sha256", secretKey).update(dataCheckString).digest("hex");
  params.set("hash", hash);
  return params.toString();
}

function futureWorkday(daysAhead = 3) {
  let parts = moscowDateOf(nowSeconds() + daysAhead * 24 * 3600);
  while (weekdayOf(parts) === 0) parts = addDays(parts, 1);
  return { parts, date: dateString(parts), dayStart: moscowDayStart(parts) };
}

function booking(overrides = {}) {
  const { date, dayStart } = futureWorkday();
  return {
    service: "classic",
    master: "anya",
    date,
    slotStart: dayStart + 10 * 60 * 60,
    name: "Анна",
    phone: "+79990000000",
    ...overrides,
  };
}

test("services and masters are exposed", async () => {
  const { app } = makeApp();
  const services = await app.inject({ method: "GET", url: "/api/services" });
  assert.equal(services.statusCode, 200);
  assert.equal(services.json().services.length, 6);

  const masters = await app.inject({ method: "GET", url: "/api/masters?service=classic" });
  assert.equal(masters.statusCode, 200);
  assert.equal(masters.json().masters.length, 3);
});

test("availability returns slots inside working hours", async () => {
  const { app } = makeApp();
  const { date } = futureWorkday();
  const res = await app.inject({
    method: "GET",
    url: `/api/availability?master=anya&service=classic&date=${date}`,
  });
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.ok(body.slots.length > 0);
  assert.equal(body.slots[0].time, "10:00");
  assert.equal(body.service.durationMin, 30);
  assert.equal(body.bufferMin, 15);
});

test("booking creates appointment and blocks the slot", async () => {
  const { app } = makeApp();
  const payload = booking();

  const created = await app.inject({ method: "POST", url: "/api/appointments", payload });
  assert.equal(created.statusCode, 201);
  const appointment = created.json().appointment;
  assert.equal(appointment.status, "pending");
  assert.ok(appointment.code);

  const again = await app.inject({ method: "POST", url: "/api/appointments", payload });
  assert.equal(again.statusCode, 409);
});

test("idempotency key returns the same appointment", async () => {
  const { app } = makeApp();
  const payload = booking();
  const headers = { "x-idempotency-key": "same-key" };

  const first = await app.inject({ method: "POST", url: "/api/appointments", headers, payload });
  assert.equal(first.statusCode, 201);
  const second = await app.inject({ method: "POST", url: "/api/appointments", headers, payload });
  assert.equal(second.statusCode, 200);
  assert.equal(second.json().appointment.id, first.json().appointment.id);
});

test("master that does not offer the service is rejected", async () => {
  const { app } = makeApp();
  const payload = booking({ master: "margo", service: "spa" });
  const res = await app.inject({ method: "POST", url: "/api/appointments", payload });
  assert.equal(res.statusCode, 400);
});

test("cancel frees the slot and hides it from my appointments", async () => {
  const { app } = makeApp();
  const payload = booking();
  const { date, dayStart } = futureWorkday();

  const created = await app.inject({ method: "POST", url: "/api/appointments", payload });
  const id = created.json().appointment.id;

  const mine = await app.inject({
    method: "GET",
    url: "/api/appointments/me?telegramUserId=dev",
  });
  assert.equal(mine.json().appointments.length, 1);

  const cancelled = await app.inject({
    method: "POST",
    url: `/api/appointments/${id}/cancel`,
    payload: { telegramUserId: "dev" },
  });
  assert.equal(cancelled.statusCode, 200);
  assert.equal(cancelled.json().appointment.status, "cancelled");

  const availability = await app.inject({
    method: "GET",
    url: `/api/availability?master=anya&service=classic&date=${date}`,
  });
  const starts = availability.json().slots.map((slot) => slot.start);
  assert.ok(starts.includes(dayStart + 10 * 60 * 60));

  const empty = await app.inject({
    method: "GET",
    url: "/api/appointments/me?telegramUserId=dev",
  });
  assert.equal(empty.json().appointments.length, 0);
});

test("admin status transitions follow the server matrix", async () => {
  const { app } = makeApp();
  const payload = booking();
  const created = await app.inject({ method: "POST", url: "/api/appointments", payload });
  const id = created.json().appointment.id;
  const admin = { authorization: "Bearer admin-token" };

  const bad = await app.inject({
    method: "PATCH",
    url: `/api/admin/appointments/${id}`,
    headers: admin,
    payload: { status: "completed" },
  });
  assert.equal(bad.statusCode, 409);

  const confirmed = await app.inject({
    method: "PATCH",
    url: `/api/admin/appointments/${id}`,
    headers: admin,
    payload: { status: "confirmed" },
  });
  assert.equal(confirmed.statusCode, 200);
  assert.equal(confirmed.json().appointment.status, "confirmed");

  const tooEarly = await app.inject({
    method: "PATCH",
    url: `/api/admin/appointments/${id}`,
    headers: admin,
    payload: { status: "completed" },
  });
  assert.equal(tooEarly.statusCode, 409);

  const cancelled = await app.inject({
    method: "PATCH",
    url: `/api/admin/appointments/${id}`,
    headers: admin,
    payload: { status: "cancelled" },
  });
  assert.equal(cancelled.statusCode, 200);
});

test("admin list returns client contacts", async () => {
  const { app } = makeApp();
  const payload = booking();
  await app.inject({ method: "POST", url: "/api/appointments", payload });

  const { date } = futureWorkday();
  const res = await app.inject({
    method: "GET",
    url: `/api/admin/appointments?from=${date}&to=${date}`,
    headers: { authorization: "Bearer admin-token" },
  });
  assert.equal(res.statusCode, 200);
  const rows = res.json().appointments;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].clientName, "Анна");
  assert.equal(rows[0].phone, "+79990000000");
});

test("admin endpoints require a session", async () => {
  const { app } = makeApp();
  const res = await app.inject({ method: "GET", url: "/api/admin/appointments" });
  assert.equal(res.statusCode, 401);
});

test("schedule and time off affect availability", async () => {
  const { app } = makeApp();
  const { date, dayStart } = futureWorkday();
  const admin = { authorization: "Bearer admin-token" };

  const closed = await app.inject({
    method: "PUT",
    url: "/api/admin/working-hours/anya",
    headers: admin,
    payload: {
      days: Array.from({ length: 7 }, (_, weekday) => ({
        weekday,
        startMin: 600,
        endMin: 1260,
        active: false,
      })),
    },
  });
  assert.equal(closed.statusCode, 200);

  const empty = await app.inject({
    method: "GET",
    url: `/api/availability?master=anya&service=classic&date=${date}`,
  });
  assert.equal(empty.json().slots.length, 0);

  await app.inject({
    method: "PUT",
    url: "/api/admin/working-hours/anya",
    headers: admin,
    payload: {
      days: Array.from({ length: 7 }, (_, weekday) => ({
        weekday,
        startMin: 600,
        endMin: 1260,
        active: weekday >= 1 && weekday <= 6,
      })),
    },
  });

  const block = await app.inject({
    method: "POST",
    url: "/api/admin/time-off",
    headers: admin,
    payload: { masterSlug: "anya", date, start: "10:00", end: "11:00" },
  });
  assert.equal(block.statusCode, 201);

  const blocked = await app.inject({
    method: "GET",
    url: `/api/availability?master=anya&service=classic&date=${date}`,
  });
  const starts = blocked.json().slots.map((slot) => slot.start);
  assert.ok(!starts.includes(dayStart + 10 * 60 * 60));
});

test("reminders are scheduled for future visits", () => {
  const now = 1_700_000_000;
  const slotStart = now + 3 * 24 * 3600;
  const rows = buildReminders(slotStart, now);
  assert.deepEqual(rows.map((row) => row.kind), ["remind24", "remind2"]);
  assert.equal(rows[0].scheduledAt, slotStart - 24 * 3600);
  assert.equal(rows[1].scheduledAt, slotStart - 2 * 3600);
});

test("reminders are created and skipped on cancel", async () => {
  const { app, repository } = makeApp();
  const payload = booking();
  const created = await app.inject({ method: "POST", url: "/api/appointments", payload });
  const id = created.json().appointment.id;

  const before = await repository.listNotifications(id);
  assert.equal(before.length, 2);
  assert.ok(before.every((row) => row.status === "pending"));

  await repository.cancelAppointment(id);

  const after = await repository.listNotifications(id);
  assert.ok(after.every((row) => row.status === "skipped"));
});

test("web booking records source web", async () => {
  const { app } = makeApp();
  const res = await app.inject({ method: "POST", url: "/api/appointments", payload: booking() });
  assert.equal(res.statusCode, 201);
  assert.equal(res.json().appointment.source, "web");
});

test("telegram booking records source telegram", async () => {
  const botToken = "123456:test-token";
  const { app } = makeApp({ telegramBotToken: botToken, webBooking: true });
  const initData = signInitData(
    { auth_date: Math.floor(Date.now() / 1000), user: { id: 777, first_name: "Иван" } },
    botToken,
  );
  const res = await app.inject({
    method: "POST",
    url: "/api/appointments",
    headers: { "x-telegram-init-data": initData },
    payload: booking(),
  });
  assert.equal(res.statusCode, 201);
  const appointment = res.json().appointment;
  assert.equal(appointment.source, "telegram");
  assert.equal(appointment.telegramUserId, "777");
});

test("web booking is rejected without initData when web booking is off", async () => {
  const { app } = makeApp({ telegramBotToken: "123456:test-token", webBooking: false });
  const res = await app.inject({ method: "POST", url: "/api/appointments", payload: booking() });
  assert.equal(res.statusCode, 401);
});

test("invalid initData is rejected even with web booking on", async () => {
  const botToken = "123456:test-token";
  const { app } = makeApp({ telegramBotToken: botToken, webBooking: true });
  const initData = signInitData(
    { auth_date: Math.floor(Date.now() / 1000), user: { id: 777 } },
    botToken,
  ).replace(/hash=([0-9a-f])/, (_m, c) => "hash=" + (c === "0" ? "1" : "0"));
  const res = await app.inject({
    method: "POST",
    url: "/api/appointments",
    headers: { "x-telegram-init-data": initData },
    payload: booking(),
  });
  assert.equal(res.statusCode, 401);
});

test("admin filters appointments by source", async () => {
  const botToken = "123456:test-token";
  const { app } = makeApp({ telegramBotToken: botToken, webBooking: true });
  const { date, dayStart } = futureWorkday();
  const initData = signInitData(
    { auth_date: Math.floor(Date.now() / 1000), user: { id: 777 } },
    botToken,
  );

  const web = await app.inject({
    method: "POST",
    url: "/api/appointments",
    payload: booking({ slotStart: dayStart + 10 * 60 * 60 }),
  });
  assert.equal(web.statusCode, 201);

  const tg = await app.inject({
    method: "POST",
    url: "/api/appointments",
    headers: { "x-telegram-init-data": initData },
    payload: booking({ slotStart: dayStart + 11 * 60 * 60 }),
  });
  assert.equal(tg.statusCode, 201);

  const admin = { authorization: "Bearer admin-token" };
  const webOnly = await app.inject({
    method: "GET",
    url: `/api/admin/appointments?from=${date}&to=${date}&source=web`,
    headers: admin,
  });
  assert.equal(webOnly.statusCode, 200);
  assert.deepEqual(webOnly.json().appointments.map((row) => row.source), ["web"]);

  const tgOnly = await app.inject({
    method: "GET",
    url: `/api/admin/appointments?from=${date}&to=${date}&source=telegram`,
    headers: admin,
  });
  assert.deepEqual(tgOnly.json().appointments.map((row) => row.source), ["telegram"]);

  const bad = await app.inject({
    method: "GET",
    url: `/api/admin/appointments?from=${date}&to=${date}&source=email`,
    headers: admin,
  });
  assert.equal(bad.statusCode, 400);
});

test("public API sends CORS headers for allowed origins and handles preflight", async () => {
  const origin = "https://landing.example";
  const { app } = makeApp({ publicOrigins: [origin] });
  const res = await app.inject({ method: "GET", url: "/api/services", headers: { origin } });
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers["access-control-allow-origin"], origin);

  const preflight = await app.inject({
    method: "OPTIONS",
    url: "/api/appointments",
    headers: { origin, "access-control-request-method": "POST" },
  });
  assert.equal(preflight.statusCode, 204);
  assert.equal(preflight.headers["access-control-allow-origin"], origin);

  const other = await app.inject({
    method: "GET",
    url: "/api/services",
    headers: { origin: "https://evil.example" },
  });
  assert.equal(other.headers["access-control-allow-origin"], undefined);
});
