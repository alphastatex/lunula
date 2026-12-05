---
id: readme-lunula
authority: fact
scope: projects/lunula
status: active
last_verified: 2026-12-05
---

# LUNULA

Нейл-студия в Москве: Telegram Mini App записи + админ-CRM + напоминания.
Демо-студия, подача «так могло бы быть у вас».

- **Лендинг:** https://alphastatex.github.io/lunula/
- **Админ-CRM:** https://bbaeql16vgr6ak8jak7k.containers.yandexcloud.net/admin/
- **Mini App:** открывается кнопкой «Записаться» в боте
  https://t.me/lunula_studio_bot; прямой URL —
  https://bbaeql16vgr6ak8jak7k.containers.yandexcloud.net/mini-app/
- **Health:** https://bbaeql16vgr6ak8jak7k.containers.yandexcloud.net/health
- **Стек:** Node.js 22 + Fastify в YC Serverless Container, YDB (адаптер
  `memory` для локали), Telegram Bot API через relay вне РФ (HMAC), Mini App без
  бандлера. Каркас — `test-admin-template`.
- **Хранение:** YDB `lunula-db`; при `REPOSITORY=memory` данные только в памяти.
- **Режим:** production (демо).

> Cloudflare (`worker/`, `web/`, `wrangler.toml`, D1) удалён из `main`. Точка
> возврата — тег `legacy-cloudflare` (`f84b08d`). Живые CF-ресурсы не удалялись.

## Скриншоты

**Лендинг — desktop (1440)**  
![Лендинг LUNULA на desktop](docs/screenshots/lunula-landing-desktop.webp)

**Лендинг — mobile (390)**  
<img src="docs/screenshots/lunula-landing-mobile.webp" width="390" alt="Лендинг LUNULA на телефоне" />

**Mini App — mobile (390)**  
<img src="docs/screenshots/lunula-mini-app.webp" width="390" alt="Mini App записи LUNULA" />

**Админ-CRM — desktop (1440)**  
![Админ-CRM LUNULA](docs/screenshots/lunula-admin.webp)

## Быстрый старт (локально)

```powershell
cd app
npm ci
npm test                     # 50/50
$env:ADMIN_LOGIN = "admin"
$env:ADMIN_PASSWORD_HASH = (node --input-type=module -e "import('./src/auth.js').then(m=>process.stdout.write(m.hashPassword('local-only-password')))")
$env:SESSION_SECRET = "local-only-session-secret"
$env:WEB_BOOKING = "true"
npm start                    # http://127.0.0.1:8080
```

- `/health`, `/admin/`, `/mini-app/` на `http://127.0.0.1:8080`.
- По умолчанию `REPOSITORY=memory`; для YDB задать `REPOSITORY=ydb`,
  `YDB_ENDPOINT`, `YDB_DATABASE`.
- Вне Telegram Mini App даёт `401` — это норма (нет `initData`).
- Webhook-proxy: `cd functions/tg-webhook-proxy; npm test` → 5/5.

Имена переменных — в `app/env.example` (только имена, без значений).

### Лендинг (anti-grid brutalism × beauty)

```powershell
npm run build:landing      # dist/ — 42 файла (шрифты + 10 фото + 4 стикера + shader vendor)
npm run preview:landing    # http://127.0.0.1:4173/
```

Форма записи рабочая и не менялась; визуальный слой — D-32, шаг 1. Анимированный
`mesh-gradient` в booking — D-37. Paper Shaders 0.0.84, Apache-2.0,
https://github.com/paper-design/shaders (LICENSE/NOTICE в
`landing/js/vendor/paper-shaders/`).

## Что внутри

- Публичная запись: услуги → мастера → дата/слот → контакты → подтверждение.
  Из браузера — при `WEB_BOOKING=true` (без Telegram); из Mini App — через
  `initData`. Источник (`web`/`telegram`) вычисляет сервер (D-24).
- Слоты: сетка 15 мин, буфер 15 мин, сервер — источник истины; двойная запись
  невозможна (уникальный ключ `master+slotStart`, конфликт → `409`),
  `idempotency_key` для повторов.
- «Мои записи» + отмена (освобождает слот; pending-напоминания → `skipped`).
- Telegram: `/start` с кнопкой Mini App, callback `confirm`/`cancel`,
  уведомление владельцу, напоминания 24ч/2ч (`POST /api/admin/reminders/run`).
- Админ-CRM (`/admin/`): вход по паролю (scrypt + HMAC cookie), календарь
  записей, матрица статусов, график 7 дней, блокировки.
- Бренд: LUNULA-токены, self-host Lora / Golos Text (woff2, OFL).
- **Лендинг** — anti-grid brutalism × beauty (D-32): визуальный слой, self-host
  Playfair Display/Montserrat/Caveat, 10 AI-generated демо-фото и 4 стикера,
  анимированный Paper Shaders `mesh-gradient` в booking (D-37), рабочая форма записи;
  `npm run build:landing` → `dist/` (42 файла).
- **Референсы к записи** — реализованы (D-36): до 3 фото, YDB
  `appointment_refs`, загрузка из Mini App и лендинга; legacy-версия только в
  теге `legacy-cloudflare`.

## Структура

- `app/src/routes/` — booking/public/auth/telegram/leads.
- `app/src/repository/` — `memory`, `ydb`, `proxy`.
- `app/src/lunula/` — время/слоты/статусы/напоминания/seed.
- `app/src/public/` — админка (`/admin/`) и Mini App (`/mini-app/`).
- `functions/tg-webhook-proxy/` — YC Function, если Telegram не доходит до
  контейнера (`TARGET_URL` + тот же `TELEGRAM_WEBHOOK_SECRET`).
- `scripts/deploy.ps1` — сборка/пуш образа в `cr.yandex` через VPS.
- `scripts/deploy-revision.ps1` — ревизия контейнера с env (dot-source).
- `scripts/remote-build.sh` — удалённая сборка/пуш.

## API

Публично:

| Метод | Путь | Назначение |
|---|---|---|
| GET | `/api/services` | активные услуги |
| GET | `/api/masters?service=slug` | мастера под услугу |
| GET | `/api/availability?master=&service=&date=` | свободные слоты |
| POST | `/api/appointments` | запись (initData + `idempotency_key`) |
| GET | `/api/appointments/me` | предстоящие записи |
| POST | `/api/appointments/:id/cancel` | отмена своей записи |
| POST | `/telegram/webhook` | `/start`, callback-кнопки |

Админ (`cookie sid`, сессия):

| Метод | Путь | Назначение |
|---|---|---|
| POST | `/api/auth/login` | вход, `HttpOnly` cookie |
| POST | `/api/auth/logout` | выход |
| GET | `/api/auth/me` | текущая сессия |
| GET | `/api/admin/appointments?from=&to=` | календарь записей |
| GET | `/api/admin/appointments/:id` | карточка записи |
| PATCH | `/api/admin/appointments/:id` | смена статуса |
| GET | `/api/admin/masters` | мастера |
| GET | `/api/admin/schedule` | график и блокировки |
| PUT | `/api/admin/working-hours/:master` | сохранить график |
| POST | `/api/admin/time-off` | добавить блокировку |
| DELETE | `/api/admin/time-off/:id` | удалить блокировку |
| POST | `/api/admin/reminders/run` | отправить созревшие напоминания |
| GET | `/api/admin/health` | health с серверным временем |

## Тесты

- `npm test` (корень) — app 50/50 + proxy 5/5.
- `cd app; npm test` — `node:test` (50/50: шаблон + LUNULA).
- `cd functions/tg-webhook-proxy; npm test` — 5/5.
- CI: `.github/workflows/ci.yml` (Node 22, оба набора тестов).

## Деплой

- Образ: `scripts/deploy.ps1 -Tag <tag> -RegistryId <id> -ImageName lunula
  -VpsHost <user@host> -SshKey <path>` — сборка на VPS, `DOCKER_BUILDKIT=0`,
  пуш в `cr.yandex`.
- Ревизия с env: `. .\scripts\deploy-revision.ps1` (dot-source; читает секреты
  из релея, генерирует `SESSION_SECRET`/`TELEGRAM_WEBHOOK_SECRET`, проверяет
  `/health`). Для обновления только образа — новая ревизия с тем же env.
- Webhook: сейчас указывает прямо на контейнер; при `Connection timed out`
  переключается на `functions.yandexcloud.net/<function>` (proxy), секрет
  `TELEGRAM_WEBHOOK_SECRET` должен совпадать у контейнера и функции.
- Cold start: первый запрос может вернуть `503 repository starting`; после
  прогрева `/health` → `ydbReady:true`, повтор проходит.

## Безопасность

- Секреты только в env ревизии / функции / карте релея; значения не в git,
  не в README, не в логах.
- Пароль админа — scrypt-хэш (`cd app; npm run hash-password`).
- `initData` проверяется HMAC-подписью; без неё запись → `401`.
- Админ-API без сессии → `401`.

## Документы

Внутренние документы (`HANDOFF.md`, `PROJECT.md`, `DECISIONS.md`, `AGENTS.md`,
`PROCESS.md`, `WINS.md`, `QA.md`, `CHANGELOG.md` и `docs/`) ведутся локально и не
публикуются. Публичный источник состояния — этот README и код.

## Лицензия

Демо-проект для портфолио; условия использования — по запросу.
