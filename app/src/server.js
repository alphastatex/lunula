import { buildApp } from "./app.js";
import { loadConfig } from "./config.js";
import { createMemoryRepository } from "./repository/memory.js";
import { createRepositoryProxy } from "./repository/proxy.js";
import { seedRepository } from "./lunula/seed.js";
import { createTelegramClient } from "./telegram.js";
import { processDueNotifications } from "./lunula/process-reminders.js";

const state = { dbError: null, ydbReady: false };

process.on("unhandledRejection", (error) => {
  state.dbError = String((error && error.message) || error);
  console.error("unhandledRejection:", state.dbError);
});

process.on("uncaughtException", (error) => {
  state.dbError = String((error && error.message) || error);
  console.error("uncaughtException:", state.dbError);
});

const config = loadConfig();
const proxy = createRepositoryProxy();

// Память — только для локальной разработки. В режиме YDB до готовности БД
// бэкенда нет: заявки не принимаем (503), чтобы не терять их в памяти процесса.
if (config.repository !== "ydb") {
  const memory = createMemoryRepository();
  seedRepository(memory);
  proxy.setBackend(memory);
}

const telegram = createTelegramClient(config);
const app = buildApp({ config, repository: proxy, state, telegram });

await app.listen({ port: config.port, host: "0.0.0.0" });

// Локальный планировщик напоминаний (опционально). В проде используется
// внешний таймер/крон, который зовёт POST /api/admin/reminders/run.
if (config.remindersIntervalMs > 0) {
  const timer = setInterval(() => {
    processDueNotifications({ repository: proxy, telegram, log: app.log }).catch((error) => {
      app.log.warn({ err: error }, "reminders run failed");
    });
  }, config.remindersIntervalMs);
  timer.unref();
}

if (config.repository === "ydb") {
  try {
    const { createYdbRepository } = await import("./repository/ydb.js");
    const repository = await createYdbRepository({
      endpoint: config.ydbEndpoint,
      database: config.ydbDatabase,
    });
    proxy.setBackend(repository);
    state.ydbReady = true;
    app.log.info("ydb repository is ready");
  } catch (error) {
    state.dbError = String((error && error.message) || error);
    app.log.error({ err: error }, "ydb init failed");
  }
} else {
  state.ydbReady = true;
}
