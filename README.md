---
id: readme-lunula
authority: fact
scope: projects/lunula
status: active
last_verified: 2026-12-01
---

# LUNULA

Нейл-студия в Москве: editorial-лендинг + Telegram Mini App записи + админ-CRM.
Демо-студия, подача «так могло бы быть у вас».

- **Live:** https://alphastatex.github.io/lunula/
- **Админка:** https://alphastatex.github.io/lunula/admin.html
- **Mini App:** https://alphastatex.github.io/lunula/miniapp.html
- **Код:** https://github.com/alphastatex/lunula
- **Стек:** vanilla HTML/CSS/ES-модули + Cloudflare Worker + D1
- **Режим:** production

## Что внутри

- Лендинг: hero-слои, прайс, преимущества, заглушки адреса и оплаты.
- Mini App: услуга → мастер → дата/слот → контакты → подтверждение.
- Движок слотов: сетка 15 мин, буфер 15 мин, сервер — источник истины.
- Защита от двойной записи: `appointment_slots` + `db.batch` + `idempotency_key`, конфликт → `409`.
- D1-схема и seed: 3 мастера, 6 услуг, 6 свотчей, график Пн–Сб.
- Проверка Telegram `initData` по HMAC-SHA256; Cloudflare Turnstile подключён,
  но выключен — домен Turnstile недоступен в целевом окружении (D-19).
- «Мои записи» + отмена (освобождает слоты).
- Уведомление владельцу о новой записи и напоминания клиенту 24ч/2ч с кнопками
  «Подтвердить»/«Отменить» (cron каждые 5 минут).
- Админ-CRM на домене Worker: вход по паролю, календарь записей, статусы,
  график мастеров и блокировки.
- Референсы к записи: до 3 фото из галереи, сжатие в браузере, приватный KV;
  мастер видит их в админке и Telegram.
- Самохостинг Lora / Golos Text (woff2, OFL) и лёгкий motion на лендинге.

## Быстрый старт

```bash
npm install
copy .dev.vars.example .dev.vars   # Windows (*nix: cp ...); dev-флаги, не коммитится
npm run db:init     # локальные миграции + seed (нужен wrangler)
npm run dev         # Worker + статика на http://127.0.0.1:8787
```

`npm run dev` поднимает Worker, который отдаёт `web/` и `/api/*` на одном
порту. Запись без Telegram разрешена только при `ENVIRONMENT=development` +
`ALLOW_DEV_BOOKING=true` из `.dev.vars` и только на localhost; в прод-конфиге
этих флагов нет.

## Админ-CRM

Статика (лендинг, Mini App, админка) живёт на **GitHub Pages**: в РФ сеть рвёт
ответы `*.workers.dev` крупнее ~3.5 КБ, поэтому воркер в проде используется
только как API. Сессия админки — `HttpOnly` cookie с `SameSite=None; Secure`,
API и Pages работают cross-origin (`Access-Control-Allow-Credentials`).

- Локально: `http://127.0.0.1:8787/admin` (воркер отдаёт статику из `web/`)
- Прод: **https://alphastatex.github.io/lunula/admin.html**
- В `.dev.vars` и в проде нужен `ADMIN_SESSION_SECRET` (минимум 32 символа).
- Пароль админа в репозитории не хранится.

Создать/сменить админа:

```powershell
$env:ADMIN_PASSWORD = "длинный-пароль"
npm run admin:hash owner       # печатает SQL для admin_users
Remove-Item Env:ADMIN_PASSWORD
```

Полученный SQL примените:

```bash
wrangler d1 execute lunula --local  --command="<SQL>"
wrangler d1 execute lunula --remote --command="<SQL>"   # прод
```

Затем откройте `/admin` (прод: https://lunula.alphastatex.workers.dev/admin),
войдите и настройте график и блокировки.

## Референсы к записи

В шаге контактов Mini App — необязательный блок «Референсы»: до 3 фото из
галереи (в том числе скриншоты Pinterest), сжатие в браузере и автозагрузка.
Запись создаётся независимо от загрузки фото; при сбое на экране успеха есть
повтор.

- Сервер принимает JPEG/PNG/WebP по magic bytes, до 3 МБ на файл.
- Файлы лежат в приватном KV namespace `lunula-references`; публичных URL нет.
- D1 хранит только метаданные (`appointment_references`).
- Админка показывает миниатюры, владелец получает фото в Telegram (best-effort).
- При отмене записи фото удаляются; после визита — автоочистка через 30 дней.
- Без KV-привязки блок фото выключен (`503`), запись продолжает работать.
- KV free tier: ~1000 записей/сутки и 1 ГБ; выдача eventual-consistent —
  миниатюра в админке может появиться с задержкой.
- R2 не используется: его активация требует способа оплаты, недоступного в РФ.

Хранилище создаётся один раз:

```bash
wrangler kv namespace create lunula-references
```

Полученный `id` впишите в `[[kv_namespaces]]` (`binding = "REFERENCES_KV"`)
в `wrangler.toml`. Локально `wrangler dev` использует локальную симуляцию KV.

## Тесты и сборка

- `npm test` — Vitest: слоты, HMAC `initData`, напоминания, Turnstile,
  пароль/PBKDF2, HMAC-сессии, rate limit, матрица статусов, график/блокировки,
  magic bytes референсов.
- `npm run test:e2e` — Playwright (нужны браузеры: `npx playwright install`).
- `npm run audit:landing` — mobile Lighthouse лендинга (JSON в `lighthouse-report.json`).
  Бюджеты: performance ≥ 80, a11y/BP/SEO ≥ 90, LCP ≤ 3.0 s, CLS ≤ 0.1;
  факт 2026-12-02 — 99 / 100 / 100 / 100, LCP 1.6 s, CLS 0.001.
- `npm run build` — `web/` → `dist/` (Node built-ins); `API_BASE` и `TURNSTILE_SITE_KEY` из env.

## Деплой

- Worker: `wrangler d1 create lunula` → вписать `database_id` в `wrangler.toml` →
  `npm run deploy:worker`; миграции: `wrangler d1 migrations apply lunula --remote`.
  Pre-deploy guard не даст задеплоить placeholder `database_id`.
- В РФ `*.workers.dev` стабильно отдаёт только небольшие ответы (~<3.5 КБ).
  Поэтому **прод-статика — GitHub Pages**: `npm run build` → `dist/` → workflow
  `.github/workflows/pages.yml`; CI-переменные `API_BASE`, `TURNSTILE_SITE_KEY`.
  Лендинг, Mini App и админка: `https://alphastatex.github.io/lunula/`.
- Worker в проде — API cross-origin (`ALLOWED_ORIGINS` включает Pages) и
  динамический `/js/config.js` (`API_BASE = origin + "/api"`). Локально
  `npm run dev` отдаёт `web/` через `[assets] run_worker_first = true`; в проде
  статику воркер дополнительно умеет отдавать из KV (`npm run upload:static`) как
  бэкап для не-РФ сетей. Telegram SDK лежит локально
  (`web/js/telegram-web-apps.js`).
- Публичный репозиторий содержит только код и README. Внутренние документы
  (`AGENTS.md`, `DECISIONS.md`, `CHANGELOG.md`, `PROJECT.md`, `QA.md`) ведутся
  локально и исключены через `.git/info/exclude` (git-guard блокирует их push).
- Секреты: `BOT_TOKEN`, `ADMIN_SESSION_SECRET`, `TURNSTILE_SECRET`,
  `TELEGRAM_WEBHOOK_SECRET`, `OWNER_CHAT_ID`.
- Vars: `MINIAPP_URL` (кнопка `/start`), `TURNSTILE_SITE_KEY` (публичный ключ;
  сейчас пуст — Turnstile выключен; на localhost Worker его не отдаёт).
- Webhook: `setWebhook` вызывается через Worker (Bot API недоступен из РФ):
  `POST /api/admin/telegram/webhook` из админки, `secret_token` = `TELEGRAM_WEBHOOK_SECRET`.
  Статус — `GET /api/admin/telegram/webhook`.
- Cron `*/5 * * * *` уже в `wrangler.toml` — обрабатывает напоминания.
- Референсы: `[[kv_namespaces]]` `REFERENCES_KV` (приватный KV). R2 не нужен.
- Turnstile **выключен** (2026-12-02): в Telegram webview/целевой сети не грузится
  `challenges.cloudflare.com`, с секретом это блокировало записи. `TURNSTILE_SECRET`
  удалён, `TURNSTILE_SITE_KEY` пуст; инфраструктура доставки ключа сохранена.
  Включать только после проверки загрузки скрипта в целевом клиенте.
- CI: без `API_BASE` сборка падает; `ENVIRONMENT` в прод не выставляется — dev-bypass выключен.

## API

| Метод | Путь | Назначение |
|---|---|---|
| GET | `/api/services` | активные услуги |
| GET | `/api/masters?service=slug` | мастера под услугу |
| GET | `/api/availability?master=&service=&date=` | свободные слоты |
| POST | `/api/appointments` | запись (initData + `X-Idempotency-Key` + `X-Turnstile-Token`) |
| POST | `/api/appointments/:id/references` | до 3 референсов (initData + `X-Idempotency-Key`, multipart) |
| GET | `/api/appointments/me` | предстоящие записи (initData) |
| POST | `/api/appointments/:id/cancel` | отмена своей записи (initData) |
| POST | `/api/telegram/webhook` | кнопки подтверждения/отмены, `/start` |

Админка (cookie-сессия, same-origin локально / cross-origin с Pages):

| Метод | Путь | Назначение |
|---|---|---|
| POST | `/api/admin/login` | вход, `HttpOnly` cookie |
| POST | `/api/admin/logout` | выход и инвалидация сессии |
| GET | `/api/admin/session` | текущая сессия |
| GET | `/api/admin/appointments?from=&to=&master=&status=` | календарь записей |
| GET | `/api/admin/appointments/:id` | карточка записи |
| PATCH | `/api/admin/appointments/:id` | смена статуса |
| GET | `/api/admin/masters` | мастера |
| GET | `/api/admin/schedule?master=slug` | график и блокировки |
| PUT | `/api/admin/working-hours/:master` | сохранить график (7 дней) |
| POST | `/api/admin/time-off` | добавить блокировку |
| DELETE | `/api/admin/time-off/:id` | удалить блокировку |
| GET | `/api/admin/references/:id` | приватное фото референса (админ-сессия) |
| GET | `/api/admin/telegram/webhook` | статус Telegram-вебхука (админ-сессия) |
| POST | `/api/admin/telegram/webhook` | `setWebhook` через Worker (админ-сессия, same-origin) |

Ошибки: `{ "error": { "code", "message" } }`.

## Для покупателя

- Что входит: лендинг, Mini App записи, админ-CRM, Telegram-напоминания.
- Как настроить: заменить услуги/мастеров в `worker/seed.sql`, бренд — в `web/css/tokens.css`.
- Админ: задать `ADMIN_SESSION_SECRET`, создать пользователя через `npm run admin:hash`,
  настроить график и блокировки в `/admin` на домене Worker.
- Референсы: создать KV namespace `lunula-references` и привязать `REFERENCES_KV`.
- Шрифты: Lora/Golos Text лежат в `web/fonts/` (OFL), подключаются локально без CDN.
- Что заменить: тексты, фото, адрес, токены Telegram/Turnstile (через секреты).

## Лицензия

Демо-проект для портфолио; условия использования — по запросу.
