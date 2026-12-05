import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { buildApp } from "../src/app.js";
import { hashPassword } from "../src/auth.js";
import { createMemoryRepository } from "../src/repository/memory.js";
import { createRepositoryProxy } from "../src/repository/proxy.js";

const config = {
  port: 0,
  telegramBaseUrl: "https://relay.example",
  telegramBotToken: "",
  telegramChatId: "100",
  miniAppUrl: "https://app.example/mini-app/",
  webhookSecret: "test-secret",
  allowedUserIds: ["42"],
  adminToken: "admin-token",
  adminLogin: "admin",
  adminPasswordHash: hashPassword("secret"),
  sessionSecret: "test-session-secret",
  cookieSecure: false,
  repository: "memory",
};

function makeApp(telegram, overrides = {}) {
  return buildApp({
    config: { ...config, ...overrides },
    repository: createMemoryRepository(),
    telegram: telegram || { sendMessage: async () => ({}), getMe: async () => ({}) },
    logger: false,
  });
}

function signInitData(fields, botToken) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(fields)) {
    params.set(key, typeof value === "string" ? value : JSON.stringify(value));
  }
  const entries = [...params.entries()].sort((a, b) =>
    a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0
  );
  const dataCheckString = entries.map(([key, value]) => `${key}=${value}`).join("\n");
  const secretKey = createHmac("sha256", "WebAppData").update(botToken).digest();
  const hash = createHmac("sha256", secretKey).update(dataCheckString).digest("hex");
  params.set("hash", hash);
  return params.toString();
}

function update(id, fromId, text) {
  return {
    update_id: id,
    message: { from: { id: fromId, first_name: "Test", username: "test" }, text },
  };
}

test("health", async () => {
  const app = makeApp();
  const res = await app.inject({ method: "GET", url: "/health" });
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().ok, true);
});

test("webhook rejects missing secret", async () => {
  const app = makeApp();
  const res = await app.inject({
    method: "POST",
    url: "/telegram/webhook",
    payload: update(1, 42, "hi"),
  });
  assert.equal(res.statusCode, 403);
});

test("webhook ignores not allowed sender", async () => {
  const app = makeApp();
  const res = await app.inject({
    method: "POST",
    url: "/telegram/webhook",
    headers: { "x-telegram-bot-api-secret-token": "test-secret" },
    payload: update(2, 99, "hi"),
  });
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().ignored, "sender not allowed");
});

test("webhook creates lead and notifies", async () => {
  const sent = [];
  const app = makeApp({
    sendMessage: async (chatId, text) => sent.push({ chatId, text }),
    getMe: async () => ({}),
  });

  const res = await app.inject({
    method: "POST",
    url: "/telegram/webhook",
    headers: { "x-telegram-bot-api-secret-token": "test-secret" },
    payload: update(3, 42, "нужен сайт"),
  });

  assert.equal(res.statusCode, 200);
  assert.ok(res.json().leadId);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].chatId, "100");

  const list = await app.inject({
    method: "GET",
    url: "/api/leads",
    headers: { authorization: "Bearer admin-token" },
  });
  const leads = list.json().leads;
  assert.equal(leads.length, 1);
  assert.equal(leads[0].text, "нужен сайт");
  assert.equal(leads[0].source, "telegram");
});

test("start command sends mini app button without creating a lead", async () => {
  const sent = [];
  const app = makeApp({
    sendMessage: async (chatId, text, extra) => sent.push({ chatId, text, extra }),
    getMe: async () => ({}),
  });

  const res = await app.inject({
    method: "POST",
    url: "/telegram/webhook",
    headers: { "x-telegram-bot-api-secret-token": "test-secret" },
    payload: update(10, 42, "/start"),
  });

  assert.equal(res.statusCode, 200);
  assert.equal(res.json().replied, "start");
  assert.equal(sent.length, 1);
  const button = sent[0].extra.reply_markup.inline_keyboard[0][0];
  assert.equal(button.web_app.url, "https://app.example/mini-app/");

  const list = await app.inject({
    method: "GET",
    url: "/api/leads",
    headers: { authorization: "Bearer admin-token" },
  });
  assert.equal(list.json().leads.length, 0);
});

test("leads api requires admin token", async () => {
  const app = makeApp();
  const res = await app.inject({ method: "GET", url: "/api/leads" });
  assert.equal(res.statusCode, 401);
});

test("create and update lead", async () => {
  const app = makeApp();
  const created = await app.inject({
    method: "POST",
    url: "/api/leads",
    headers: { authorization: "Bearer admin-token" },
    payload: { name: "Иван", contact: "+79990000000", text: "звонок" },
  });
  assert.equal(created.statusCode, 201);
  const lead = created.json().lead;

  const updated = await app.inject({
    method: "PATCH",
    url: "/api/leads/" + lead.id,
    headers: { authorization: "Bearer admin-token" },
    payload: { status: "done" },
  });
  assert.equal(updated.statusCode, 200);
  assert.equal(updated.json().lead.status, "done");
});

test("delete lead removes it", async () => {
  const app = makeApp();
  const created = await app.inject({
    method: "POST",
    url: "/api/leads",
    headers: { authorization: "Bearer admin-token" },
    payload: { name: "Иван", contact: "@ivan" },
  });
  const id = created.json().lead.id;

  const deleted = await app.inject({
    method: "DELETE",
    url: "/api/leads/" + id,
    headers: { authorization: "Bearer admin-token" },
  });
  assert.equal(deleted.statusCode, 200);

  const list = await app.inject({
    method: "GET",
    url: "/api/leads",
    headers: { authorization: "Bearer admin-token" },
  });
  assert.equal(list.json().leads.length, 0);
});

test("delete lead returns 404 for missing", async () => {
  const app = makeApp();
  const res = await app.inject({
    method: "DELETE",
    url: "/api/leads/missing",
    headers: { authorization: "Bearer admin-token" },
  });
  assert.equal(res.statusCode, 404);
});

test("delete lead requires admin token", async () => {
  const app = makeApp();
  const res = await app.inject({
    method: "DELETE",
    url: "/api/leads/missing",
  });
  assert.equal(res.statusCode, 401);
});

test("login rejects wrong password", async () => {
  const app = makeApp();
  const res = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { login: "admin", password: "wrong" },
  });
  assert.equal(res.statusCode, 401);
});

test("login sets session cookie and opens api", async () => {
  const app = makeApp();
  const login = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { login: "admin", password: "secret" },
  });
  assert.equal(login.statusCode, 200);
  assert.ok(login.json().ok);

  const setCookie = login.headers["set-cookie"];
  assert.ok(setCookie && setCookie.includes("sid="));
  const cookie = setCookie.split(";")[0];

  const me = await app.inject({
    method: "GET",
    url: "/api/auth/me",
    headers: { cookie },
  });
  assert.equal(me.statusCode, 200);
  assert.equal(me.json().login, "admin");

  const leads = await app.inject({
    method: "GET",
    url: "/api/leads",
    headers: { cookie },
  });
  assert.equal(leads.statusCode, 200);
});

test("rejects forged session cookie", async () => {
  const app = makeApp();
  const res = await app.inject({
    method: "GET",
    url: "/api/leads",
    headers: { cookie: "sid=forged.value" },
  });
  assert.equal(res.statusCode, 401);
});

test("serves admin page", async () => {
  const app = makeApp();
  const res = await app.inject({ method: "GET", url: "/admin/" });
  assert.equal(res.statusCode, 200);
  assert.match(res.headers["content-type"], /text\/html/);
  assert.match(res.body, /<form id="login-form"/);
});

test("root redirects to admin", async () => {
  const app = makeApp();
  const res = await app.inject({ method: "GET", url: "/" });
  assert.equal(res.statusCode, 302);
  assert.equal(res.headers.location, "/admin/");
});

test("mini app page is served", async () => {
  const app = makeApp();
  const res = await app.inject({ method: "GET", url: "/mini-app/" });
  assert.equal(res.statusCode, 200);
  assert.match(res.body, /id="lead-form"/);
});

test("mini app loads self-hosted Telegram SDK", async () => {
  const app = makeApp();
  const page = await app.inject({ method: "GET", url: "/mini-app/" });
  assert.match(page.body, /telegram-web-app\.js/);

  const sdk = await app.inject({ method: "GET", url: "/mini-app/telegram-web-app.js" });
  assert.equal(sdk.statusCode, 200);
  assert.match(sdk.headers["content-type"], /javascript/);
  assert.match(sdk.body, /Telegram\.WebView/);
});

test("public lead creates lead and notifies", async () => {
  const sent = [];
  const app = makeApp({
    sendMessage: async (chatId, text) => sent.push({ chatId, text }),
    getMe: async () => ({}),
  });

  const res = await app.inject({
    method: "POST",
    url: "/api/public/leads",
    payload: { name: "Анна", contact: "@anna", text: "консультация" },
  });

  assert.equal(res.statusCode, 201);
  assert.ok(res.json().leadId);
  assert.equal(sent.length, 1);

  const list = await app.inject({
    method: "GET",
    url: "/api/leads",
    headers: { authorization: "Bearer admin-token" },
  });
  assert.equal(list.json().leads[0].source, "mini-app");
});

test("public lead blocks honeypot silently", async () => {
  const app = makeApp();
  const res = await app.inject({
    method: "POST",
    url: "/api/public/leads",
    payload: { name: "Bot", contact: "x", website: "spam.example" },
  });
  assert.equal(res.statusCode, 201);
  assert.equal(res.json().leadId, undefined);
});

test("public lead validates fields", async () => {
  const app = makeApp();
  const res = await app.inject({
    method: "POST",
    url: "/api/public/leads",
    payload: { name: "" },
  });
  assert.equal(res.statusCode, 400);
});

test("does not accept leads while ydb repository is starting", async () => {
  const app = buildApp({
    config: { ...config, repository: "ydb" },
    repository: createRepositoryProxy(),
    telegram: { sendMessage: async () => ({}), getMe: async () => ({}) },
    logger: false,
  });

  const res = await app.inject({
    method: "POST",
    url: "/api/public/leads",
    payload: { name: "Иван", contact: "@ivan" },
  });
  assert.equal(res.statusCode, 503);
  assert.equal(res.json().error, "repository starting");
});

test("public lead requires valid initData when bot token is set", async () => {
  const botToken = "123456:test-token";
  const app = makeApp(null, { telegramBotToken: botToken });
  const initData = signInitData(
    { auth_date: Math.floor(Date.now() / 1000), user: { id: 777, first_name: "Иван" } },
    botToken
  );

  const missing = await app.inject({
    method: "POST",
    url: "/api/public/leads",
    payload: { name: "Иван", contact: "@ivan" },
  });
  assert.equal(missing.statusCode, 401);

  const ok = await app.inject({
    method: "POST",
    url: "/api/public/leads",
    payload: { name: "Иван", contact: "@ivan", initData },
  });
  assert.equal(ok.statusCode, 201);
  assert.ok(ok.json().leadId);

  const list = await app.inject({
    method: "GET",
    url: "/api/leads",
    headers: { authorization: "Bearer admin-token" },
  });
  assert.equal(list.json().leads[0].telegramUserId, 777);
});

test("public lead rejects tampered initData", async () => {
  const botToken = "123456:test-token";
  const app = makeApp(null, { telegramBotToken: botToken });
  const initData = signInitData(
    { auth_date: Math.floor(Date.now() / 1000), user: { id: 777, first_name: "Иван" } },
    botToken
  );
  const tampered = initData.replace(/hash=([0-9a-f])/, (_m, c) =>
    "hash=" + (c === "0" ? "1" : "0")
  );

  const res = await app.inject({
    method: "POST",
    url: "/api/public/leads",
    payload: { name: "Иван", contact: "@ivan", initData: tampered },
  });
  assert.equal(res.statusCode, 401);
});

test("public lead rejects expired initData", async () => {
  const botToken = "123456:test-token";
  const app = makeApp(null, { telegramBotToken: botToken });
  const initData = signInitData(
    { auth_date: Math.floor(Date.now() / 1000) - 90000, user: { id: 777 } },
    botToken
  );
  const res = await app.inject({
    method: "POST",
    url: "/api/public/leads",
    payload: { name: "Иван", contact: "@ivan", initData },
  });
  assert.equal(res.statusCode, 401);
});
