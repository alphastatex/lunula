const test = require("node:test");
const assert = require("node:assert/strict");

const { createHandler } = require("../index.js");

const TARGET = "https://container.example/telegram/webhook";
const SECRET = "test-webhook-secret";
const BODY = '{"update_id":1,"message":{"text":"/start"}}';

function mockFetch(response = { status: 200, body: '{"ok":true}', contentType: "application/json" }) {
  const calls = [];
  return {
    calls,
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return {
        status: response.status,
        headers: { get: () => response.contentType },
        text: async () => response.body,
      };
    },
  };
}

function event(secret = SECRET, body = BODY, extra = {}) {
  return {
    httpMethod: "POST",
    headers: { "x-telegram-bot-api-secret-token": secret },
    body,
    ...extra,
  };
}

test("forwards a valid update to the container", async () => {
  const { calls, fetchImpl } = mockFetch();
  const handler = createHandler({ targetUrl: TARGET, secret: SECRET, fetchImpl });

  const result = await handler(event());

  assert.equal(result.statusCode, 200);
  assert.equal(result.body, '{"ok":true}');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, TARGET);
  assert.equal(calls[0].options.body, BODY);
  assert.equal(calls[0].options.headers["x-telegram-bot-api-secret-token"], SECRET);
});

test("rejects a missing or wrong secret without calling the container", async () => {
  const { calls, fetchImpl } = mockFetch();
  const handler = createHandler({ targetUrl: TARGET, secret: SECRET, fetchImpl });

  const missing = await handler({ httpMethod: "POST", body: BODY, headers: {} });
  const wrong = await handler(event("wrong"));

  assert.equal(missing.statusCode, 403);
  assert.equal(wrong.statusCode, 403);
  assert.equal(calls.length, 0);
});

test("decodes a base64 body", async () => {
  const { calls, fetchImpl } = mockFetch();
  const handler = createHandler({ targetUrl: TARGET, secret: SECRET, fetchImpl });

  const result = await handler(
    event(SECRET, Buffer.from(BODY, "utf8").toString("base64"), { isBase64Encoded: true }),
  );

  assert.equal(result.statusCode, 200);
  assert.equal(calls[0].options.body, BODY);
});

test("returns 502 when the container is unreachable", async () => {
  const handler = createHandler({
    targetUrl: TARGET,
    secret: SECRET,
    fetchImpl: async () => {
      throw new Error("timeout");
    },
  });

  const result = await handler(event());
  assert.equal(result.statusCode, 502);
});

test("rejects non-POST methods", async () => {
  const handler = createHandler({ targetUrl: TARGET, secret: SECRET, fetchImpl: mockFetch().fetchImpl });
  const result = await handler({ httpMethod: "GET", headers: {} });
  assert.equal(result.statusCode, 405);
});
