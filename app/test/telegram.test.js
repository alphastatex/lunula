import test from "node:test";
import assert from "node:assert/strict";

import { createTelegramClient, relaySignature } from "../src/telegram.js";

function captureFetch(response = { ok: true, result: { message_id: 1 } }) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    return { json: async () => response };
  };
  return { calls, fetchImpl };
}

test("relay mode signs requests and uses the project path", async () => {
  const { calls, fetchImpl } = captureFetch();
  const client = createTelegramClient(
    {
      telegramBaseUrl: "https://relay.example",
      telegramProject: "demo-project",
      telegramRelaySecret: "secret",
      telegramBotToken: "",
    },
    fetchImpl,
    () => 1700000000,
  );

  await client.sendMessage(100, "hello");

  assert.equal(calls.length, 1);
  const { url, options } = calls[0];
  assert.equal(url, "https://relay.example/tg/demo-project/sendMessage");
  assert.equal(options.headers["x-relay-timestamp"], "1700000000");
  assert.equal(
    options.headers["x-relay-signature"],
    relaySignature("secret", "1700000000", "demo-project", "sendMessage", options.body),
  );
});

test("relay mode stays on the legacy path without a project", async () => {
  const { calls, fetchImpl } = captureFetch();
  const client = createTelegramClient(
    {
      telegramBaseUrl: "https://relay.example",
      telegramProject: "",
      telegramRelaySecret: "",
      telegramBotToken: "",
    },
    fetchImpl,
    () => 1700000000,
  );

  await client.getMe();

  assert.equal(calls[0].url, "https://relay.example/tg/getMe");
  assert.equal(calls[0].options.headers["x-relay-signature"], undefined);
});

test("direct mode uses the bot token in the URL", async () => {
  const { calls, fetchImpl } = captureFetch();
  const client = createTelegramClient(
    {
      telegramBaseUrl: "",
      telegramProject: "",
      telegramRelaySecret: "",
      telegramBotToken: "123:abc",
    },
    fetchImpl,
    () => 1700000000,
  );

  await client.getMe();

  assert.equal(calls[0].url, "https://api.telegram.org/bot123:abc/getMe");
});

test("project without a relay secret is a configuration error", () => {
  assert.throws(
    () =>
      createTelegramClient(
        {
          telegramBaseUrl: "https://relay.example",
          telegramProject: "demo-project",
          telegramRelaySecret: "",
          telegramBotToken: "",
        },
        async () => ({ json: async () => ({ ok: true }) }),
      ),
    /TELEGRAM_RELAY_SECRET/,
  );
});

test("telegram errors are propagated", async () => {
  const { fetchImpl } = captureFetch({ ok: false, description: "bad request", error_code: 400 });
  const client = createTelegramClient(
    {
      telegramBaseUrl: "https://relay.example",
      telegramProject: "demo-project",
      telegramRelaySecret: "secret",
      telegramBotToken: "",
    },
    fetchImpl,
  );

  await assert.rejects(() => client.sendMessage(1, "x"), /bad request/);
});
