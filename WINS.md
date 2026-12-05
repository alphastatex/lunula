---
id: wins-lunula
authority: fact
scope: projects/lunula
status: active
last_verified: 2026-12-05
---

# WINS — подтверждённые успехи

Только то, что проверено и имеет источник. Планы и гипотезы сюда не пишем.

## Landing v1.7 — anti-grid brutalism × beauty, шаг 1 (2026-12-05, D-32)

- Гибридный визуальный лендинг собран: hero с CSS scroll-driven кинетикой,
  bento-доказательства, галерея-коллаж, organic-портрет, отзывы с
  аватарами за краями, запись + FAQ, контакты. Палитра и шрифты — по брифу.
- Форма записи и `booking.js` не менялись; smoke: 5 fieldset, 14 form-хуков,
  3/3 поля контактов, submit появляется, дублей id нет.
- `build:landing` → 25 файлов; 8 CC0-фото и Montserrat возвращены из `HEAD`,
  Playfair Display/Caveat — self-host OFL.
- Мобильный 500: `scrollWidth == clientWidth`; кинетика отключена; шрифты
  loaded; 10 изображений с alt. Источник: `DECISIONS.md` D-32,
  `CHANGELOG.md` v1.7, smoke-прогон 2026-12-05.
- Browser E2E формы против локального app: 6 услуг → 3 мастера → 7 дат → слот
  16:30 → контакты → success, код `3B223B83`, `RESULT: PASS`. Источник:
  `QA.md`, `CHANGELOG.md` v1.7, прогон 2026-12-05.
- Шаг 2 (reveals/hover/кинетика цитаты) ещё не сделан — в WINS не входит.

## Wireframe-лендинг (2026-12-05, D-31)

- Визуальный дизайн снят, лендинг переведён в ч/б wireframe; форма записи
  сохранена и проверена E2E (услуга → мастер → дата → слот → контакты →
  success, console errors 0). Источник: `DECISIONS.md` D-31, `CHANGELOG.md` v1.6.
- `build:landing` собирает 6 файлов без шрифтов/картинок/vendor; Three.js убран
  из `landing/package.json`.

## Инженерные победы (historical, до миграции)

- Слоты с защитой от двойной записи: `appointment_slots` PK + `db.batch` +
  `idempotency_key`, конфликт → `409`. Источник: `DECISIONS.md` D-03/D-11,
  `tests/unit/slots.test.js`.
- Telegram-напоминания и уведомление владельцу проверены в проде.
  Источник: `CHANGELOG.md:199-216`.
- Админ-CRM: логин, календарь, статусы, график, блокировки.
  Источник: `CHANGELOG.md:101-118`, `tests/unit/*`.
- Lighthouse mobile лендинга: 99/100/100/100, LCP 1.6 s.
  Источник: `QA.md:27-34`.
- Тесты: 74/74 (2026-12-04). Источник: `npm test`.

## 2026-12-04 — аудит как факт

- Аудит и постмортем собраны с источниками и статусами, без «Cloudflare плохой».
  Источник: `docs/AUDIT-LUNULA.md`, `docs/CLOUDFLARE-POSTMORTEM.md`.
- Выводы о причинах неудачи разнесены на «ошибочное решение» и «ограничение
  платформы». Источник: `docs/CLOUDFLARE-POSTMORTEM.md` §5.

## 2026-12-04 — шаблон внедрён локально

- `app/` собран на Fastify: публичная запись, слоты, CRM, напоминания.
  Источник: `app/src/`, `app/test/lunula.test.js`.
- Тесты: **41/41** в `app` (29 шаблон + 12 LUNULA) и **5/5** proxy.
  Источник: `npm test` 2026-12-04.
- Локальный смоук: `/health` ok, `/admin/` и `/mini-app/` 200, запись `201`,
  дубль `409`, админ-логин и смена статуса, без сессии `401`.
  Источник: вывод локального сервера на `:8090`.
- Двойная запись закрыта на уровне движка: `appointment_slots` + конфликт `409`.
  Источник: `booking creates appointment and blocks the slot`.

## 2026-12-05 — YDB проверен на реальной базе

- YDB-адаптер проверен не только тестами памяти: seed 6/3/15, availability
  42 слота, booking `201`, повтор `200`, конфликт `409`, отмена освобождает
  слот, матрица статусов. Источник: прогон на `lunula-db` 2026-12-05.
- `/health` с `REPOSITORY=ydb` → `{"ok":true,"repository":"ydb","ydbReady":true}`.
- Найден и исправлен реальный баг: параллельные запросы в одной YDB-сессии
  (`Promise.all`) ломали выборку записи. Источник: `app/src/repository/ydb.js`,
  воспроизведение `There's another active operation in the session`.
- В YC созданы свободные ресурсы: контейнер `lunula`, SA `lunula-runner` с
  минимальными ролями. Источник: `yc serverless container get lunula`,
  `yc ydb database list-access-bindings lunula-db`.
- Образ `lunula:h1` собран на Aeza VPS и запушен в `cr.yandex`;
  digest `sha256:09b07c40468b1257ae7b90887ca0abdcdd769f1ca8854ccfa1c152ac1fd4128d`.
  Источник: вывод `scripts/deploy.ps1` 2026-12-05.
- Root-пароль VPS использован один раз для добавления deploy-ключа; дальше
  деплой идёт по ключу через `deploy.ps1 -SshKey`. Источник: успешные SSH-проверка
  и push 2026-12-05.
- Контейнер `lunula` получил ревизию `bbagirsc5s5csnkk4rub` (образ `lunula:h1`),
  публичный `/health` → `{"ok":true,"repository":"ydb","ydbReady":true}`,
  API отдаёт 6 услуг / 3 мастеров / 42 слота. Источник: запросы к
  `bbaeql16vgr6ak8jak7k.containers.yandexcloud.net` 2026-12-05.
- Прямой webhook к контейнеру не прошёл (`Connection timed out`); создана
  отдельная функция `lunula-tg-webhook-proxy` (id `d4ekegshnhcoj6ji2ku3`),
  webhook переключён на неё, `pending_update_count: 0`. Источник:
  `getWebhookInfo` 2026-12-05.
- E2E: `/start` ответил кнопкой Mini App; запись `D2186E27` (8 декабря 11:15,
  Марго) создана из Mini App, лежит в YDB как `pending`, уведомление владельцу
  пришло. Напоминания `remind24`/`remind2` — `pending`. Источник: Telegram и
  выборка из `lunula-db` 2026-12-05.
- Админка: вместо «недоделанного дизайна» найден CSS-баг —
  `.panel { display: grid; }` перебивал `[hidden]`. Одна строка
  `[hidden] { display: none !important; }` вернула вкладки
  «График»/«Блокировки» и скрытие формы логина; выкачен `lunula:h2`
  (ревизия `bbamgldb5sb0so9fbrc0`). Источник: живой `/admin/styles.css` и
  ревизия контейнера 2026-12-05.
- I.1: владелец вживую (Ctrl+F5) подтвердил — вкладки «График»/«Блокировки»
  переключаются, форма логина скрыта после входа. Источник: подтверждение
  владельца 2026-12-05.
- I.2: фактическая отправка напоминания подтверждена контролируемым прогоном.
  Временная `due`-строка `notification` к `D2186E27` → `POST
  /api/admin/reminders/run` с админ-сессией → `{"due":1,"sent":1,"skipped":0,
  "failed":0}`, строка `status:"sent"`, сообщение пришло в Telegram владельца.
  Тестовая строка удалена; исходные `remind24`/`remind2` остались `pending`.
  Источник: ответ эндпоинта и выборка из YDB 2026-12-05.
- Cold start подтверждён: первый запрос `503 repository starting`, после
  прогрева `/health` → `ok:true, ydbReady:true`, повтор `200`. Источник:
  прогон 2026-12-05.

## Чего здесь нет

- Референсы к записи в новом `app/` вне MVP миграции (D-23, решение владельца
  2026-12-05); реализуются отдельным этапом после G.
- G (вычистка Cloudflare) не начат.
