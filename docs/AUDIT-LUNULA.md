---
id: audit-lunula
authority: fact
scope: projects/lunula
status: active
last_verified: 2026-12-04
---

# AUDIT LUNULA — состояние до миграции (read-only)

> Аудит собран без изменений кода. Каждое утверждение — со статусом и источником
> (D15 test-admin). Где доказательства нет — `hypothesis` или `needs verification`.

## 1. Репозиторий и деплой

| Параметр | Значение | Статус | Источник |
|---|---|---|---|
| Репозиторий | `https://github.com/alphastatex/lunula` | fact | `git remote -v` |
| Текущая ветка | `main` (up to date с `origin/main`) | fact | `git status` |
| HEAD | `f84b08d chore: cache-bust miniapp URL for Telegram webview` | fact | `git log` |
| Ветки | `main`, `known-good`; remote `origin/known-good` | fact | `git branch -a` |
| Теги-бэкапы | `backup/known-good-394b8c1`, `backup/pre-rollback`, `backup/rf-pages-experiment` | fact | `git tag` |
| Рабочее дерево | **грязное**: 8 изменённых файлов + 4 untracked (см. §10) | fact | `git status` |
| Live лендинг | `https://alphastatex.github.io/lunula/` (GitHub Pages) | fact | `README.md:14`, `.github/workflows/pages.yml` |
| API/Worker | `https://lunula.alphastatex.workers.dev` | fact | `README.md:137`, `wrangler.toml` |
| Unit-тесты | 74/74 зелёные | fact | `npm test` 2026-12-04 |

Baseline, при котором админка последний раз открывалась у владельца: дерево
`394b8c1`, воркер-версия `1b72bdfc` (`README.md:127-130`). На текущей сети
работоспособность **не подтверждена** — статус `needs verification`.

## 2. Что завязано на Cloudflare

### 2.1 Worker и маршруты

Один Worker `lunula` (`wrangler.toml:1-3`), роутер в `worker/src/index.js`.

| Маршрут | Назначение |
|---|---|
| `GET /api/health` | health |
| `GET /api/services` | услуги |
| `GET /api/masters` | мастера по услуге |
| `GET /api/availability` | свободные слоты (сервер считает) |
| `POST /api/appointments` | запись (initData + idempotency + Turnstile) |
| `POST /api/appointments/:id/references` | до 3 референсов (multipart) |
| `GET /api/appointments/me` | «мои записи» (initData) |
| `POST /api/appointments/:id/cancel` | отмена своей записи |
| `POST /api/telegram/webhook` | callback-кнопки + `/start` |
| `/api/admin/*` | логин, сессия, календарь, статусы, график, блокировки, референсы, webhook |
| прочее | статика из `web/` (локально) / `302` на Pages (прод) |

Источник: `worker/src/index.js:51-316`. Cron `*/5 * * * *` — напоминания и очистка
референсов (`wrangler.toml` `[triggers]`, `worker/src/index.js:86-90`).

### 2.2 D1: схема, таблицы, объём

`wrangler.toml` `[[d1_databases]]` binding `DB`, `database_name = "lunula"`,
`database_id` задан. Миграции 0001–0004.

| Таблица | Роль |
|---|---|
| `services` | услуги (6 в seed) |
| `masters` | мастера (3 в seed) |
| `master_services` | связь мастер↔услуга |
| `designs` | свотчи дизайнов (6 в seed) |
| `working_hours` | график по дням недели |
| `time_off` | блокировки |
| `clients` | клиенты (telegram_user_id, name, phone) |
| `appointments` | записи + статус + `idempotency_key` |
| `appointment_slots` | занятость 15-мин сетки, `PRIMARY KEY(master_id, slot_start)` |
| `admin_users` / `admin_sessions` | админ и сессии |
| `admin_login_throttle` | rate limit логина |
| `notifications` | owner/remind24/remind2 + статус |
| `appointment_references` | метаданные фото, ключ KV в колонке `r2_key` |

Источник: `worker/migrations/0001_init.sql`–`0004_reference_idempotency.sql`.
Объём реальных данных в прод-D1 **не проверен** в этом аудите (нет доступа к
remote D1 из read-only сессии) — статус `needs verification`. Seed — демо-данные
(`worker/seed.sql`).

### 2.3 Turnstile

Код проверки есть (`worker/src/lib/turnstile.js`), но в проде **выключен**:
`TURNSTILE_SECRET` удалён, site key пуст (D-19, `DECISIONS.md:166-179`,
`QA.md:111-113`). Причина: `challenges.cloudflare.com` не загружался в webview.
Статус: historical/выключено; инфраструктура доставки ключа осталась.

### 2.4 Pages / DNS

- Статика — GitHub Pages (`alphastatex.github.io/lunula`), workflow
  `.github/workflows/pages.yml`.
- Worker `302`-редиректит запросы к статике с `*.workers.dev` на Pages
  (`worker/src/index.js:304-310`, `PUBLIC_SITE_URL`).
- DNS/домен Cloudflare не используется: Worker живёт на `workers.dev`.
  Custom domain не настроен — статус fact по `wrangler.toml` и `README.md`.

### 2.5 wrangler / deploy / CI

| Элемент | Что делает | Источник |
|---|---|---|
| `wrangler.toml` | Worker, D1, Assets, cron, vars | файл в корне |
| `npm run dev` | `wrangler dev` | `package.json` |
| `npm run db:init` | `wrangler d1 migrations apply` + seed | `package.json` |
| `npm run deploy:worker` | `check-wrangler.mjs` + `wrangler deploy` | `package.json` |
| `scripts/build.mjs` | `web/` → `dist/`, генерирует `config.js` | файл |
| `scripts/check-wrangler.mjs` | guard от placeholder `database_id` | файл |
| `scripts/admin-user.mjs` | PBKDF2-хеш админа + SQL | файл |
| CI | только GitHub Pages publish; CF Worker деплой вручную | `.github/workflows/pages.yml` |

### 2.6 Cloudflare-специфичные env и секреты (только имена)

Vars: `ALLOWED_ORIGINS`, `MINIAPP_URL`, `PUBLIC_SITE_URL`, `TURNSTILE_SITE_KEY`
(`wrangler.toml`). Секреты (`wrangler secret`): `BOT_TOKEN`, `OWNER_CHAT_ID`,
`ADMIN_SESSION_SECRET`, `TURNSTILE_SECRET`, `TELEGRAM_WEBHOOK_SECRET`
(`README.md:134-136`, `.dev.vars.example`). Значения не читались и не выводились.

## 3. Бот

| Параметр | Значение | Статус | Источник |
|---|---|---|---|
| Username | в репозитории не зафиксирован | needs verification | grep пуст |
| Webhook | ставится через `POST /api/admin/telegram/webhook`, `secret_token = TELEGRAM_WEBHOOK_SECRET` | fact | `README.md:137-139`, `worker/src/api/admin/telegram.js` |
| `chat_id` владельца | секрет `OWNER_CHAT_ID` | fact | `wrangler.toml` комментарий |
| Allowed users | отдельного `ALLOWED_USER_IDS` в LUNULA нет; доступ — через Telegram `initData` записи | fact | `worker/src/lib/identity.js`, `initdata.js` |
| `/start` | `sendMessage` c inline `web_app` на `MINIAPP_URL` | fact | `worker/src/api/telegram.js:44-54` |
| Callback | `confirm:<id>` / `cancel:<id>` с проверкой владельца | fact | `worker/src/api/telegram.js:63-100` |

Токен и username в открытом виде не выводились.

## 4. Админка / CRM

- Вход: логин+пароль, PBKDF2-SHA256 100000, HMAC-сессия, TTL 12 ч, rate limit
  5/15 мин, `HttpOnly` cookie + (в незакоммиченных изменениях) `Authorization: Bearer`
  для cross-origin с Pages (`DECISIONS.md:205-224`, diff `worker/src/lib/admin-guard.js`).
- Сущности: записи (`appointments`), клиенты (имя/телефон в карточке), мастера,
  график (`working_hours`), блокировки (`time_off`), референсы.
- Статусы и переходы (`worker/src/lib/appointment-status.js`):
  `pending → confirmed|cancelled`; `confirmed → completed|no_show|cancelled`;
  `completed/cancelled/no_show` — терминальные. `completed/no_show` только после
  начала визита.
- UI: вкладки «Записи», «График», «Блокировки» (`web/js/admin/app.js`).
- Выгрузки (CSV/Excel): **нет** — v2 (`PROJECT.md:64`).

## 5. Mini App

- Шаги: услуга → мастер → дата/слот → контакты (+референсы) → подтверждение
  (`web/miniapp.html`, `web/js/miniapp/*`).
- Поля контактов: имя, телефон, комментарий; референсы до 3 фото (JPEG/PNG/WebP,
  сжатие в браузере).
- Слоты: сервер — источник истины, сетка 15 мин, буфер 15 мин
  (`worker/src/lib/slots.js`, `availability`).
- «Мои записи» и отмена; защита от двойной записи (`appointment_slots` PK +
  `db.batch` + `idempotency_key`).
- Локальный Telegram SDK (`web/js/telegram-web-apps.js`), без CDN.

## 6. Напоминания

- Таблица `notifications`, типы `owner`, `remind24`, `remind2`.
- Cron `*/5` вызывает `processDueNotifications` (`worker/src/api/notifications.js`).
- Отправка через `worker/src/lib/telegram.js` (`sendMessage`, `sendPhoto`).
- Кнопки «Подтвердить»/«Отменить» в напоминании (`worker/src/lib/reminders.js:83-92`).
- Отмена записи помечает pending-напоминания `skipped` (D-13, `QA.md`).

## 7. Данные: реальные или тестовые

- **LUNULA — проект для портфолио; реальных заявок клиентов и ПД нет.**
  Статус: fact, источник — явное указание владельца (2026-12-04).
- Seed — демо (`3 мастера, 6 услуг, 6 свотчей`), `worker/seed.sql`.
- Вывод для плана: **чистый старт**. Проверка/миграция D1 не требуется;
  read-only просмотр остаётся опциональным, а не обязательным шагом.

## 8. Грабли и симптомы (подтверждённые)

| Симптом | Подтверждение | Статус |
|---|---|---|
| `*.workers.dev` в целевой сети висит в Chromium, крупные ответы обрываются | `CHANGELOG.md:15-20`, D-21 `DECISIONS.md:216-219` | fact |
| Статику с Worker пришлось увести на Pages (`302`) | `worker/src/index.js:304-310` | fact |
| `challenges.cloudflare.com` не грузится в Telegram webview → Turnstile ломал записи | D-19 `DECISIONS.md:166-179` | fact |
| R2 требует карту → референсы перевели на KV | D-20 `DECISIONS.md:181-193` | fact |
| PBKDF2 > 100000 отклоняется WebCrypto Workers → логин 500 | D-16 `DECISIONS.md:120-130` | fact |
| Pages и Worker пришлось связывать cross-origin (CORS/Origin/Bearer) | diff `worker/src/lib/http.js`, `admin-guard.js`; `host-transport.test.js` | fact (незакоммичено) |
| Прямая доставка Telegram в РФ | в LUNULA не документирована отдельным тестом; в test-admin H1 refuted | hypothesis для LUNULA / fact для test-admin |

## 9. Технический долг / риски

- Рабочее дерево грязное: транспортные правки не закоммичены (`git status`).
- `README.md` местами противоречит коду (R2 vs KV, cookie-Strict vs Bearer).
- Лендинг/README ссылаются на `miniapp.html?v=20261202b`, а `wrangler.toml`
  `MINIAPP_URL` уже указывает на Pages.
- Деплой Worker — вручную; CI публикует только Pages.
- Нет `HANDOFF.md`, `PROCESS.md`, `WINS.md`, папки `docs/` до этого аудита.

## 10. Незакоммиченные изменения (важно для миграции)

```
M web/js/admin/api.js
M web/js/admin/app.js
M web/js/miniapp/api.js
M worker/src/api/admin/auth.js
M worker/src/index.js
M worker/src/lib/admin-guard.js
M worker/src/lib/http.js
M wrangler.toml
?? lighthouse-report-clean.json
?? lighthouse-report-noav.json
?? lighthouse-report.json
?? tests/unit/host-transport.test.js
```

Смысл: переход админки на `Authorization: Bearer`, CORS с отражением Origin,
preflight до админ-роутера, редирект статики на Pages, таймауты 15 с. Это уже
частично «уход от CF-модели», но всё ещё в Cloudflare-транспорте.
Статус: fact (существует в рабочем дереве), не закоммичено.

## 11. Вывод аудита

LUNULA технически живой, но целиком построен на Cloudflare Worker + D1 +
Pages с обходными путями под сеть РФ. Unit-тесты зелёные (74/74), но прод-путь
зависит от `workers.dev`, который в целевой сети нестабилен. Для перехода на
test-admin-шаблон нужно: зафиксировать legacy-точку, вынести логику слотов/CRM/
напоминаний, заменить транспорт (YC + relay) и хранение (YDB), затем отключить CF.

Следующий шаг по процессу — постмортем и план миграции; разрушительные действия
(удаление CF, ротация секретов, деплой) — только после подтверждения владельцем.
