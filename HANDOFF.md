---
id: handoff-lunula
authority: fact
scope: projects/lunula
status: active
last_verified: 2026-12-05
---

# HANDOFF — текущее состояние LUNULA

## Где мы

- Этап: **H, I, G выполнены; web-booking шаг 1 (API + источник) готов; лендинг
  v1.7 шаг 1 — anti-grid brutalism × beauty** (D-24, D-32). Контейнер, YDB,
  релей, бот и webhook подключены; `/start`, запись из Mini App и напоминание
  проверены end-to-end. Референсы — вне MVP (D-23). Cloudflare удалён из `main`.
  Следующий этап — motion-слой лендинга (шаг 2: reveals, hover-пометки,
  кинетика цитаты), затем mobile/perf/a11y (шаг 3), деплой `dist/` и prod-E2E
  web-booking.
- Точка возврата: тег `legacy-cloudflare` → `f84b08d`.
- Новый код: `app/` (Fastify + Mini App + админ-CRM), `functions/tg-webhook-proxy/`,
  `scripts/deploy.ps1`, `scripts/deploy-revision.ps1`, `.github/workflows/ci.yml`.
- Старый код: `worker/`, `web/`, `wrangler.toml` **удалены из `main`** (G);
  доступны в теге `legacy-cloudflare`; CF-транспортные правки —
  `docs/legacy-cf-transport.patch`. Живые CF-ресурсы не удалялись.

## H: что сделано (2026-12-05)

### Данные и приложение

- YDB `lunula-db` (free tier): id `etnon2em4t82k352q125`, endpoint
  `grpcs://ydb.serverless.yandexcloud.net:2135`, database
  `/ru-central1/b1gt4nu1avqqf74if9vo/etnon2em4t82k352q125`.
- Seed: 6 услуг, 3 мастера, 15 связей «мастер↔услуга», график Пн–Сб 10:00–21:00.
- YDB-адаптер проверен на реальной базе: availability 42 слота, запись `201`,
  повтор `200`, конфликт `409`, отмена освобождает слот, матрица статусов,
  ранний `completed` → `409`.
- Исправлен баг `app/src/repository/ydb.js`: `Promise.all` с запросами в одной
  YDB-сессии давал `There's another active operation in the session`; заменено
  на последовательные вызовы в трёх местах.

### YC и образ

- Container `lunula`: id `bbaeql16vgr6ak8jak7k`,
  URL `https://bbaeql16vgr6ak8jak7k.containers.yandexcloud.net/`.
- SA `lunula-runner`: id `aje8fhviirs96mdk58ja`; `ydb.editor` на `lunula-db`,
  `container-registry.images.puller` на registry `crpas08h62b4vgfl7a23`.
- Образ `cr.yandex/crpas08h62b4vgfl7a23/lunula:h1`,
  digest `sha256:09b07c40468b1257ae7b90887ca0abdcdd769f1ca8854ccfa1c152ac1fd4128d`.
- Ревизия `bbamgldb5sb0so9fbrc0` ACTIVE (образ `lunula:h2`); предыдущая
  `bbagirsc5s5csnkk4rub` (h1). Публичный invoke разрешён.
- CSS-фикс админки: `[hidden] { display: none !important; }` в
  `app/src/public/styles.css`; вкладки «Записи/График/Блокировки» и скрытие
  формы логина после входа теперь работают. Образ `lunula:h2`,
  digest `sha256:50e6b2b19e118e3bf0caba7ad367b5f11f5e29233b7d475719fb62f0f5202610`.
- Для доступа к VPS создан deploy-ключ `~/.ssh/lunula_deploy_ed25519` (root-пароль
  использован один раз); `scripts/deploy.ps1` принимает `-SshKey`.

### Релей, бот, webhook

- В `/etc/telegram-relay/projects.json` добавлен проект `lunula` (свой
  `signingSecret`, `allowedMethods`: `getMe`, `sendMessage`, `answerCallbackQuery`,
  `editMessageReplyMarkup`); loopback `getMe` → `ok:true`.
- Бот: `@lunula_studio_bot`; в BotFather включён Mini App / Menu Button на
  `https://bbaeql16vgr6ak8jak7k.containers.yandexcloud.net/mini-app/`.
- Прямой webhook на контейнер дал `last_error_message: Connection timed out`,
  `pending_update_count` рос. Переключено на отдельную функцию
  `lunula-tg-webhook-proxy` (id `d4ekegshnhcoj6ji2ku3`,
  `https://functions.yandexcloud.net/d4ekegshnhcoj6ji2ku3`, версия
  `d4ek37s008cughdb4u4b`, `allUsers` invoker).
- `setWebhook` на функцию: `pending_update_count: 0`, новый `/start` доставлен.
  В `getWebhookInfo` остался старый `last_error` с временем до успешного `/start`
  (21:36:31); после него сообщение дошло — считать историческим.

### E2E (2026-12-05)

- `/start` → бот ответил текстом и кнопкой «Записаться».
- Запись из Mini App создана: код `D2186E27`, 8 декабря 11:15, Марго,
  «Классический маникюр».
- Уведомление владельцу пришло в Telegram.
- В YDB запись `D2186E27` в статусе `pending`; напоминания `remind24` и
  `remind2` — `pending`.
- I.2: отправка напоминания подтверждена контролируемым прогоном — временная
  `due`-строка → `POST /api/admin/reminders/run` → `due:1, sent:1, failed:0`,
  строка `sent`, сообщение пришло; тестовая строка удалена.
- `/admin/` и `/mini-app/` → 200; админ-API без сессии → 401.

## Landing v1.7 — anti-grid brutalism × beauty (2026-12-05, шаг 1)

- Решение D-32: гибрид брифа владельца и продающей структуры. Палитра
  `#F5EDE4` / `#D4A5A5` / `#6B4E71`; self-host Playfair Display + Montserrat +
  Caveat (OFL woff2); landing-токены — `landing/assets/tokens.css`.
- Структура: hero → боли → bento «почему мы» → галерея-коллаж → о студии +
  мастера + шаги → отзывы → запись + FAQ → контакты. Статичная таблица
  «Услуги и цены» удалена: дублировала шаг выбора услуги в рабочей форме.
- Форма записи и `booking.js` **не менялись**; все id/классы/шаги сохранены.
  Smoke: 5 fieldset, 14 form-хуков, 3/3 поля контактов, submit появляется.
- 8 CC0-фото возвращены из `HEAD`; Montserrat — из `HEAD`; Playfair/Caveat и
  OFL скачаны локально. `build:landing` → 25 файлов.
- Hero: CSS scroll-driven кинетика акцентного слова (desktop, reduced-motion
  выключен), фото за рамками, frosted CTA поверх фото, doodle, sticker.
  Галерея/отзывы: overlap, grain, frosted-подписи, handwritten-звёзды.
- Мобильный: stacked layout, overlap убран, кинетика отключена; горизонтального
  скролла нет. Проверки: app 47/47, proxy 5/5; smoke desktop/mobile — 1×h1,
  7×h2, 12×h3, нет дублей id, 10 изображений с alt, шрифты loaded.
- Browser E2E формы против локального app (`memory`, `WEB_BOOKING=true`,
  `PUBLIC_ORIGINS=http://127.0.0.1:4173`): 6 услуг → 3 мастера → 7 дат → слот
  16:30 → контакты → success, код `3B223B83`, `RESULT: PASS`.
- Шаг 2 (следующий): IntersectionObserver fade/slide, hover-пометки, кинетика
  цитаты в «О студии», custom cursor (опционально).

## Проверено локально

| Проверка | Результат |
|---|---|
| `cd app && npm ci && npm test` | **47/47** (29 шаблон + 18 LUNULA) |
| `cd functions/tg-webhook-proxy && npm test` | **5/5** |
| `npm start` (memory) + `/health` | `{"ok":true,"repository":"memory","ydbReady":true}` |
| `npm start` (`REPOSITORY=ydb`) + `/health` | `{"ok":true,"repository":"ydb","ydbReady":true}` |
| Контейнер `/health` | `{"ok":true,"repository":"ydb","ydbReady":true}` |
| Контейнер `/api/services`, `/api/masters`, availability | 6 услуг, 3 мастера, 42 слота |
| YDB seed | 6 услуг, 3 мастера, 15 связей |
| YDB booking | `201`, повтор `200`, конфликт `409`, cancel |
| `/admin/`, `/mini-app/` | 200 |
| админ-API без сессии | 401 |

## Что внутри нового app/

- Публичная запись: услуги, мастера, availability, создание записи, «мои записи»,
  отмена; `initData` при заданном `TELEGRAM_BOT_TOKEN`.
- Слоты: 15-мин сетка, буфер 15, сервер — источник истины, конфликт → `409`,
  `idempotency_key`.
- CRM: календарь по диапазону, карточка с контактами, матрица статусов,
  график 7 дней, блокировки.
- Telegram: `/start` с кнопкой Mini App, callback `confirm/cancel`, уведомление
  владельцу, напоминания 24ч/2ч (`POST /api/admin/reminders/run`).
- Repository: `memory` (проверен) и `ydb` (проверен на реальной YDB).
- Бренд app: LUNULA-токены, Lora/Golos Text; лендинг — Playfair Display /
  Montserrat / Caveat (D-32).

## I закрыт

- I.1: владелец вживую (Ctrl+F5) подтвердил вкладки и скрытие формы логина
  на `lunula:h2` (`bbamgldb5sb0so9fbrc0`).
- I.2: фактическая отправка напоминания подтверждена контролируемым прогоном
  (`due:1, sent:1, failed:0`, строка `sent`, сообщение пришло; тестовая строка
  удалена). Исходные `remind24`/`remind2` остаются `pending`.
- Референсы к записи в новом `app/` — **вне MVP миграции** (D-23, решение
  владельца 2026-12-05); отдельным этапом после G, предпочтительно YDB blob.
- Финальный коммит/пуш — только по явной просьбе.

## G выполнен (2026-12-05)

- CF-части удалены из `main`: `worker/`, `web/`, `wrangler.toml`, D1-миграции,
  Vitest/Playwright, Turnstile, `package.json`/`package-lock.json`,
  `vitest.config.js`, `playwright.config.js`, `jsconfig.json`, `tests/`,
  `scripts/build.mjs|admin-user.mjs|check-wrangler.mjs`, `.dev.vars.example`,
  `.github/workflows/pages.yml`.
- Перед удалением сохранены CF-транспортные правки: `docs/legacy-cf-transport.patch`
  (9 файлов, применяется к `f84b08d`) + `docs/legacy-cf/host-transport.test.js`.
- Полный legacy — в теге `legacy-cloudflare`. Живые CF-ресурсы не удалялись.
- `main` теперь без CF runtime; `.github/workflows/ci.yml` тестирует `app/` +
  `functions/tg-webhook-proxy/`. После G: `app` 41/41, proxy 5/5; после
  web-booking шага 1 — `app` 47/47.
- Лендинг: `web/` ушёл в тег; текущая Pages-версия — последний деплой. Новый
  `landing/` v1.7 (D-32) собирается в `dist/` (25 файлов); деплой на Pages —
  шаг 3, после motion-слоя.

## Web-booking (шаг 1, 2026-12-05)

- Решение **D-24**: web-запись из браузера при `WEB_BOOKING=true`; источник
  `source` (`web`/`telegram`) вычисляет сервер (валидный `initData` → telegram,
  иначе web); Turnstile не используем; CORS по allowlist `PUBLIC_ORIGINS`.
- `appointments.source`: YDB-колонка + идемпотентный `ALTER TABLE`; старые строки
  выводят источник из `telegramUserId` (например, `D2186E27` → `telegram`).
- API: без `initData` при `WEB_BOOKING=false` → `401`; невалидный `initData` →
  `401` в любом режиме; CORS-префлайт `OPTIONS → 204`.
- Админка: фильтр «Источник» + поле в карточке; `?source=` валидируется.
- Тесты: `app` **47/47** (+6). Env-имена в `app/env.example`: `WEB_BOOKING`,
  `PUBLIC_ORIGINS`.
- Ещё не сделано: env на ревизии, лендинг на Pages, живой E2E (шаги 2–3).

## Следующий шаг

1. Шаг 2 лендинга: IntersectionObserver fade/slide, hover-пометки, кинетика
   цитаты в «О студии», custom cursor (опционально); затем шаг 3 —
   mobile/perf/a11y-полировка, axe/Lighthouse.
2. Задеплоить `dist/` (25 файлов) на Pages, подключить форму к контейнеру
   (`PUBLIC_ORIGINS`), CTA/форма без обязательного Telegram.
3. Ревизия с `WEB_BOOKING=true`; живой E2E из браузера (источник «Сайт») и из
   Telegram (источник «Telegram»).
4. Референсы на YDB (D-23) — отдельный этап.
5. Финальный коммит/пуш — только по явной просьбе.

## Скрипты и операции (шпаргалка)

- `scripts/deploy.ps1` — сборка и пуш образа в `cr.yandex` на VPS.
  Параметры: `-Tag`, `-RegistryId`, `-ImageName`, `-VpsHost`, `-SshKey`,
  `-AppDir`, `-DryRun`.

  ```powershell
  powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\deploy.ps1 `
    -Tag h2 -RegistryId crpas08h62b4vgfl7a23 -ImageName lunula `
    -VpsHost root@79.137.205.109 `
    -SshKey "$env:USERPROFILE\.ssh\lunula_deploy_ed25519"
  ```

  Внутри: `yc iam create-token` → `docker login` на VPS → `tar` → `scp` →
  `scripts/remote-build.sh` (`DOCKER_BUILDKIT=0 docker build/push`) → проверка
  тега в registry.

- `scripts/deploy-revision.ps1` — ревизия контейнера с env. Запускать
  **dot-source**, чтобы `$webhookSecret` остался в сессии:

  ```powershell
  cd C:\Users\alphastates\Desktop\projects\lunula
  . .\scripts\deploy-revision.ps1
  ```

  Спрашивает `TELEGRAM_CHAT_ID`, `ADMIN_LOGIN`, пароль (ввод скрыт); читает
  bot token и `signingSecret` из релея; генерирует `SESSION_SECRET` и
  `TELEGRAM_WEBHOOK_SECRET`; создаёт ревизию, разрешает публичный invoke,
  проверяет `/health`. Параметры: `-ContainerName`, `-Image`,
  `-ServiceAccountId`, `-YdbEndpoint`, `-YdbDatabase`, `-RelayBase`,
  `-MiniAppUrl`, `-VpsHost`, `-SshKey`.

- `scripts/remote-build.sh` — удалённая сборка/пуш, вызывается из `deploy.ps1`.

- `functions/tg-webhook-proxy/` — YC Function, если Telegram не доходит до
  контейнера. Создание/обновление:

  ```powershell
  yc serverless function create --name lunula-tg-webhook-proxy
  yc serverless function version create --function-name lunula-tg-webhook-proxy `
    --runtime nodejs22 --entrypoint index.handler --memory 128m --execution-timeout 15s `
    --source-path functions/tg-webhook-proxy `
    --environment "TARGET_URL=https://<container>/telegram/webhook,TELEGRAM_WEBHOOK_SECRET=<same-as-app>"
  yc serverless function allow-unauthenticated-invoke lunula-tg-webhook-proxy
  ```

  Webhook ставится с VPS через релей (loopback), секрет передаётся по stdin:

  ```powershell
  $payload = @{ url="https://functions.yandexcloud.net/<function-id>"; secret_token=$webhookSecret; drop_pending_updates=$true } | ConvertTo-Json -Compress
  $payload | ssh ... root@<vps> "curl -sS -X POST http://127.0.0.1:8081/admin/lunula/setWebhook -H 'content-type: application/json' --data-binary @-"
  ```

- `cd app; npm run hash-password` — scrypt-хэш админ-пароля (пароль вводится
  скрыто, в файл не пишется).
- Локально: `cd app; npm ci; npm test; npm start`;
  `cd functions/tg-webhook-proxy; npm test`.

Не запускать `yc ... revision list --format json` без фильтра: он печатает
env-секреты. В скриптах JSON парсится в переменную, значения не печатаются.

## Инфраструктурные факты

- Yandex Cloud используем **без денег**: free tier + имеющийся грант. Платные
  ресурсы не создаём; при упоре в платный лимит — стоп и предупреждение.
- Релей **один на проекты**: `/tg/<project>/<method>` + HMAC, токены в
  `/etc/telegram-relay/projects.json`. Для LUNULA — свой slug и свой
  `signingSecret`.
- Лендинг: `landing/` v1.7 (D-32), `dist/` — 25 файлов; форма записи рабочая и
  не менялась. Старый `web/` — в теге `legacy-cloudflare`; текущая Pages-версия —
  последний дизайн-деплой, пока v1.7 не задеплоен.
- Домен контейнера по умолчанию — `containers.yandexcloud.net`.

## Правила

- Секреты только в env; значения не печатать.
- Не коммитить/пушить без явной просьбы.
- Живые CF-ресурсы не удалялись; не удалять без явного решения.
- Публичный репозиторий шаблона не создавать (test-admin D16).
