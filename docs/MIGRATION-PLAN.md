---
id: migration-plan
authority: plan
scope: projects/lunula
status: active
last_verified: 2026-12-05
---

# ПЛАН МИГРАЦИИ — Cloudflare → test-admin-шаблон (YC + YDB + relay)

> Статус: **plan** (не сделано). Владелец подтверждает этот план до шага 4
> (вычистка Cloudflare). Секретов и реальных ID здесь нет — только имена и
> плейсхолдеры. Источник подхода: `C:\Users\alphastates\Desktop\projects\test-admin-template`,
> `test-admin/docs/SYSTEM.md`, `test-admin/docs/PLAYBOOK.md`.

## 0. Принципы

- Сначала новый код локально и зелёные тесты, потом инфраструктура, потом
  отключение Cloudflare. Не наоборот.
- Эталон `test-admin` не режем; LUNULA-специфику (слоты, CRM, напоминания) в
  шаблон не тащим (D14).
- Бренд LUNULA сохраняется; лендинг — wireframe (D-31), визуальный дизайн
  вернётся отдельным этапом.
- Все утверждения — со статусом; секреты — только имена.
- Стоп-точки: перед удалением CF, ротацией секретов, платными ресурсами,
  коммитом/пушем, публикацией.

## 1. Матрица «старое → новое»

| Старое (LUNULA сейчас) | Новое | Действие |
|---|---|---|
| Cloudflare Worker (`worker/src/`) | Fastify в YC Serverless Container (`app/`) | перенести логику API в роуты/репозиторий шаблона |
| Cloudflare D1 | YDB (адаптер `repository/ydb.js`) | либо чистый старт, либо миграция данных |
| Turnstile | серверная валидация + HMAC `initData` (+ rate limit) | Turnstile не переносим (D-19) |
| Worker routes `/api/*` | Fastify routes `/api/*` | сохранить контракты, где возможно |
| Cookie/Bearer админ-сессия на Worker | сессионная cookie шаблона (scrypt + HMAC) | переписать auth под шаблон |
| `wrangler secret` | env ревизии YC / карта релея / env функции | пересоздать |
| Прямой Bot API из Worker | relay вне РФ (HMAC) | `TELEGRAM_API_BASE` + `TELEGRAM_RELAY_*` |
| Webhook на Worker | прямой URL контейнера; при таймауте — YC Function proxy | см. §6 |
| Статика на Pages + redirect с Worker | статика из приложения (`/admin/`, `/mini-app/`, лендинг) | лендинг — wireframe (D-31), убрать cross-origin |
| `wrangler deploy` вручную | Docker → `cr.yandex` → ревизия | `DOCKER_BUILDKIT=0` |
| CI публикует Pages | CI: тесты (+ build/push опционально) | только тесты обязательны |

## 2. Feature parity (что обязано работать после)

| Функция LUNULA | Где в новом коде | Критерий |
|---|---|---|
| Услуги (6) | `Repository` + услуги в YDB/seed | `GET /api/services` |
| Мастера по услуге | `Repository` | `GET /api/masters?service=` |
| Слоты 15 мин + буфер 15 | серверный расчёт в приложении | `GET /api/availability` |
| Двойная запись невозможна | транзакция/уникальный ключ в Repository | параллель → один `201`, второй `409` |
| Запись Mini App (initData) | `init-data.js` + `POST /api/appointments` | валидный `initData` → создано |
| Референсы до 3 фото | не входит в MVP миграции (D-23) | вынесено на этап после G (YDB blob) |
| «Мои записи» + отмена | routes | `/me`, cancel освобождает слот |
| CRM: календарь, статусы | admin routes + UI | статусы/переходы как сейчас |
| График и блокировки | `working_hours`/`time_off` в Repository | меняют availability |
| Уведомление владельцу | `telegram.js` через relay | приходит в чат |
| Напоминания 24ч/2ч | планировщик/крон в приложении | `pending → sent/skipped/failed` |
| `/start` + Mini App кнопка | `MINI_APP_URL` + BotFather | кнопка открывает Mini App |

Важно: тесты шаблона — `app` 29/29 и proxy 5/5 (`test-admin/docs/TEMPLATE-PUBLISH.md:18-21`).
После переноса LUNULA-тестов счёт изменится; критерий — все зелёные.

## 3. Данные: миграция или чистый старт

- **Решение: чистый старт.** LUNULA — портфолио, реальных заявок/клиентов и ПД
  нет (факт, явное указание владельца 2026-12-04). См. `docs/AUDIT-LUNULA.md` §7.
- Создаём YDB заново и наполняем seed (`3 мастера, 6 услуг, 6 свотчей`, график).
- D1 не мигрируем; read-only проверка не обязательна.
- Референсы (KV) не переносим; фича реализуется заново, без старых файлов.
- Runtime-таблицы (`clients`, `appointments`, `notifications`) стартуют пустыми.

## 4. Секреты (только имена)

Создаются заново:
- `TELEGRAM_BOT_TOKEN` — в карте релея и env ревизии (для `initData`).
- `TELEGRAM_RELAY_SECRET` — HMAC приложение ↔ релей.
- `TELEGRAM_WEBHOOK_SECRET` — одинаковый в `setWebhook`, env proxy, env приложения.
- `SESSION_SECRET` — подпись cookie.
- `ADMIN_PASSWORD_HASH` — scrypt-хеш (пароль не в git).
- `ADMIN_LOGIN`, `TELEGRAM_CHAT_ID`, `ALLOWED_USER_IDS`, `MINI_APP_URL`,
  `COOKIE_SECURE`, `REPOSITORY`, `YDB_ENDPOINT`, `YDB_DATABASE`.
- `TARGET_URL` — для функции proxy.

Ротируются/выводятся из эксплуатации CF:
- `BOT_TOKEN` (CF secret) — после переключения бота на relay.
- `ADMIN_SESSION_SECRET`, `TURNSTILE_SECRET`, `OWNER_CHAT_ID`,
  `TELEGRAM_WEBHOOK_SECRET` (CF) — после проверки нового пути.
- Значения не печатать и не коммитить; при необходимости — `@BotFather /revoke`.

## 5. Откат

- До удаления CF создать тег/ветку `legacy-cloudflare` (точка возврата).
- Живые CF-ресурсы (Worker, D1, KV, Pages) **не удалять**, пока новый путь не
  проверен E2E.
- Откат приложения в YC: новая ревизия с прежним образом и актуальным env
  (кнопки «откатить» нет).
- Откат вебхука: `setWebhook` обратно на рабочий URL с тем же секретом.
- Откат репозитория: `git checkout legacy-cloudflare` / тег.

## 6. Webhook: прямой → proxy

1. Сначала `setWebhook` напрямую на `https://<CONTAINER_HOST>/telegram/webhook`.
2. `getWebhookInfo` (с VPS через loopback): `last_error_message` отсутствует,
   `pending_update_count` не растёт.
3. Если `Connection timed out` и pending растёт:
   - задеплоить `functions/tg-webhook-proxy/` как YC Function;
   - `TARGET_URL` = URL контейнера `/telegram/webhook`;
   - `TELEGRAM_WEBHOOK_SECRET` — тот же;
   - `yc serverless function allow-unauthenticated-invoke`;
   - `setWebhook` на `https://functions.yandexcloud.net/<FUNCTION_ID>`;
   - при необходимости `drop_pending_updates: true`.

Правило: секрет одинаков в трёх местах (setWebhook, proxy, app). Источник:
`test-admin-template/functions/tg-webhook-proxy/README.md`, `test-admin/docs/PLAYBOOK.md` §5.4.

## 7. BotFather

- Mini App **включён** (Menu Button / Main Mini App) → `https://<LUNULA_HOST>/mini-app/`.
- Кнопка меню ведёт на `MINI_APP_URL`.
- Иначе `sendMessage` с inline `web_app` падает, и `/start` молчит, хотя Mini App
  из меню открывается (подтверждено в test-admin).
- Имя бота можно менять, username — нет (PLAYBOOK §5.1).

## 8. Инфраструктура YC + существующий релей

**Деньги:** используем только бесплатные инструменты Яндекса — free tier и
имеющийся грант. Платные ресурсы не создавать. Если шаг упирается в платный
лимит — остановиться и предупредить владельца.

1. Отдельная YDB для LUNULA (не общая с test-admin), в пределах free tier.
2. Registry можно общий; имя образа `lunula`.
3. SA с минимальными правами (`container-registry.images.puller`, `ydb.editor`).
4. `DOCKER_BUILDKIT=0 docker build -t cr.yandex/<REGISTRY_ID>/lunula:<tag> app`
   → `docker push`.
5. Контейнер/ревизия, env (только имена), `allow-unauthenticated-invoke`.
6. `/health` → `ok:true`, `repository:"ydb"`, `ydbReady:true`.

**Релей уже существует и мультипроектный.** Новый релей не поднимаем. На VPS
в `/etc/telegram-relay/projects.json` добавляем запись проекта `lunula`:
`token`, `signingSecret`, `allowedMethods`; перезапускаем `telegram-relay`.
Приложение зовёт `/tg/lunula/<method>` с HMAC (`TELEGRAM_API_BASE`,
`TELEGRAM_RELAY_PROJECT=lunula`, `TELEGRAM_RELAY_SECRET`). Маршруты разных
проектов разводятся по slug, токены — в карте релея (не в коде/образе/URL/git).
Проверка — loopback `curl -X POST http://127.0.0.1:8081/admin/lunula/getMe`
→ `ok:true`, токен не печатать.

Стоимость релея уже оплачена (€5.93/мес, общий на проекты).

## 9. Порядок работ

| Шаг | Работа | Статус | Стоп? |
|---|---|---|---|
| A | Аудит (этот файл + `AUDIT-LUNULA.md`, `CLOUDFLARE-POSTMORTEM.md`) | done | показать владельцу — да |
| B | Подтверждение плана владельцем | done (2026-12-04) | да |
| C | Тег/ветка `legacy-cloudflare` | done (`f84b08d`) | да |
| D | Скопировать шаблон: `app/`, `scripts/`, `functions/`, `.github/` | done | — |
| E | Перенести LUNULA-специфику: слоты, CRM, напоминания, бренд | done (локально) | — |
| F | Локально: `npm ci`, `npm test`, `npm start`, `/health`, `/admin/`, `/mini-app/`; proxy 5/5 | done (41/41, 5/5) | показать diff — да |
| G | Вычистить CF из основной ветки; legacy сохранён | **done (2026-12-05)**: CF-код удалён, патч правок `docs/legacy-cf-transport.patch`; тег `legacy-cloudflare` | да |
| H | Бот, релей, YC, Docker, webhook | **done (2026-12-05)**: YDB, образ `lunula:h2`, ревизия, релей, бот, webhook через function proxy; `/start` и запись из Mini App работают | платное — да |
| I | E2E и документация | **I закрыт**: `/start`, booking `D2186E27` → YDB → уведомление; админку владелец подтвердил; отправка напоминания подтверждена контролируемым прогоном (`due:1, sent:1`); референсы вне MVP (D-23) | да |

Открытое расхождение с parity закрыто решением D-23: референсы вынесены за MVP
миграции и будут реализованы отдельным этапом после G (предпочтительно YDB blob).
YDB-адаптер проверен на реальной `lunula-db` 2026-12-05; при проверке исправлен
баг параллельных запросов в одной YDB-сессии. Ревизия `bbamgldb5sb0so9fbrc0`
(`lunula:h2`, CSS-фикс админки) ACTIVE; прямой webhook Telegram →
`containers.yandexcloud.net` дал `Connection timed out`, поэтому webhook
переключён на отдельную функцию `lunula-tg-webhook-proxy`
(`d4ekegshnhcoj6ji2ku3`), pending=0. E2E:
`/start`, запись `D2186E27` из Mini App → YDB → уведомление владельцу.
I.1/I.2 закрыты 2026-12-05: владелец подтвердил вкладки/скрытие логина, а
отправка напоминания проверена контролируемым прогоном (`due:1, sent:1`, строка
`sent`, тестовая строка удалена; исходные `remind24`/`remind2` остаются `pending`).
Референсы вне MVP миграции (D-23, 2026-12-05) — отдельным этапом после G.
Следующий этап — G.

## 10. DoD миграции

- `cd app; npm test` зелёный (47/47); `cd functions/tg-webhook-proxy; npm test`
  зелёный (5/5).
- Лендинг: `npm run build:landing` → 6 файлов; форма записи проходит
  услуга → мастер → дата → слот → контакты → success (D-31).
- `/health`, `/admin/`, `/mini-app/` работают; Mini App без Telegram → `401` (норма).
- В коде нет CF runtime-зависимостей; `wrangler.toml`/D1/`worker/`/`web/`/
  Turnstile удалены из main (этап G).
- `legacy-cloudflare` сохранён как точка возврата.
- Бот, релей, YC, Docker, webhook подключены после локальной проверки.
- E2E: `/start`, Mini App, заявка → YDB → админка, уведомление, напоминания.
- `pending_update_count` не растёт; `last_error_message` нет.
- BotFather: Mini App включён, кнопка меню настроена.
- Секретов в репозитории нет; документация обновлена.

## 11. Открытые вопросы (к владельцу)

1. ~~Чистый старт или миграция D1?~~ — решено: **чистый старт** (портфолио, нет ПД).
2. Домен для контейнера: `containers.yandexcloud.net` или custom domain?
3. Лендинг: **wireframe (D-31)**. Визуальный дизайн снят; `landing/` — каркас
   с рабочей формой, `dist/` — 6 файлов. Исходник `web/` — в теге
   `legacy-cloudflare`; живая Pages-версия — последний дизайн-деплой. Решить:
   деплоить wireframe на Pages и когда вернуть визуальный дизайн.
4. Референсы: **решено (D-23)** — вне MVP миграции, отдельным этапом после G;
   перенос старых KV-данных не делаем.
5. Подтверждение плана целиком (стоп-точка перед шагом C/G).
