const { timingSafeEqual } = require("node:crypto");

function readHeader(event, name) {
  const headers = (event && event.headers) || {};
  const wanted = name.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === wanted) return headers[key];
  }
  return "";
}

function json(statusCode, payload) {
  return {
    statusCode,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  };
}

function safeEqual(actual, expected) {
  const a = Buffer.from(String(actual || ""), "utf8");
  const b = Buffer.from(String(expected || ""), "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

function createHandler({ targetUrl, secret, fetchImpl = fetch }) {
  return async function handler(event = {}) {
    const method = event.httpMethod || (event.requestContext && event.requestContext.httpMethod);
    if (method && method !== "POST") {
      return json(405, { ok: false, error: "method_not_allowed" });
    }
    if (!secret) {
      return json(500, { ok: false, error: "TELEGRAM_WEBHOOK_SECRET is missing" });
    }
    if (!safeEqual(readHeader(event, "x-telegram-bot-api-secret-token"), secret)) {
      return json(403, { ok: false, error: "invalid webhook secret" });
    }
    if (!targetUrl) {
      return json(500, { ok: false, error: "TARGET_URL is missing" });
    }

    const body = event.isBase64Encoded
      ? Buffer.from(event.body || "", "base64").toString("utf8")
      : event.body || "";

    let upstream;
    try {
      upstream = await fetchImpl(targetUrl, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-telegram-bot-api-secret-token": secret,
        },
        body,
        signal: AbortSignal.timeout(10000),
      });
    } catch {
      return json(502, { ok: false, error: "container_unreachable" });
    }

    const text = await upstream.text();
    const contentType =
      typeof upstream.headers?.get === "function"
        ? upstream.headers.get("content-type")
        : "application/json; charset=utf-8";

    return {
      statusCode: upstream.status,
      headers: { "content-type": contentType || "application/json; charset=utf-8" },
      body: text,
    };
  };
}

const handler = createHandler({
  targetUrl: process.env.TARGET_URL,
  secret: process.env.TELEGRAM_WEBHOOK_SECRET,
});

exports.handler = handler;
exports.createHandler = createHandler;
