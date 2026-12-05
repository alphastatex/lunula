---
id: handoff-lunula
authority: fact
scope: projects/lunula
status: active
last_verified: 2026-12-05
---

# HANDOFF — текущее состояние LUNULA

## Где мы

- Этап: **H, I, G, A (дизайн админки), B (референсы) выполнены; web-booking в
  проде; лендинг v1.7 задеплоен на Pages** (D-24, D-32–D-36). Контейнер, YDB,
  релей, бот и webhook подключены; `/start`, запись из Mini App, напоминание,
  web-запись, референсы из Mini App и с сайта, удаление фото при отмене —
  проверены end-to-end. Cloudflare удалён из `main`.
- Prod: ревизия `bba031uap2u0smupt5hq` на образе `lunula:h7`
  (digest `sha256:8a19825819617214ad927d98e8c3581df7edf340dd5e2f0346a10988d887bcb6`;
  env сохранён: `WEB_BOOKING=true`, `PUBLIC_ORIGINS=https://alphastatex.github.io`),
  Mini App в теме лендинга; `/health` → `repository:"ydb"`, `ydbReady:true`;
  `/api/services` → 200 после прогрева.
- Live: https://alphastatex.github.io/lunula/ (Pages, auto-deploy);
  админка https://bbaeql16vgr6ak8jak7k.containers.yandexcloud.net/admin/.
- Последние коммиты: `9353643` (Mini App theme), `57fcdec` (mesh-gradient),
  `49f358e` (фото/стикеры), `ea656bd` (refs UI), `18ce51d` (refs server).
- Точка возврата: тег `legacy-cloudflare` → `f84b08d`.
- Новый код: `app/` (Fastify + Mini App + админ-CRM), `functions/tg-webhook-proxy/`,
  `scripts/deploy.ps1`, `scripts/deploy-revision.ps1`,
  `.github/workflows/ci.yml`, `.github/workflows/pages.yml`.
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
  OFL скачаны локально. `build:landing` → 25 файлов (на шаге 1; сейчас 26).
- Hero: CSS scroll-driven кинетика акцентного слова (desktop, reduced-motion
  выключен), фото за рамками, frosted CTA поверх фото, doodle, sticker.
  Галерея/отзывы: overlap, grain, frosted-подписи, handwritten-звёзды.
- Мобильный: stacked layout, overlap убран, кинетика отключена; горизонтального
  скролла нет. Проверки: app 47/47, proxy 5/5; smoke desktop/mobile — 1×h1,
  7×h2, 12×h3, нет дублей id, 10 изображений с alt, шрифты loaded.
- Browser E2E формы против локального app (`memory`, `WEB_BOOKING=true`,
  `PUBLIC_ORIGINS=http://127.0.0.1:4173`): 6 услуг → 3 мастера → 7 дат → слот
  16:30 → контакты → success, код `3B223B83`, `RESULT: PASS`.
## Landing v1.7 — шаги 2–3, дизайн и деплой (2026-12-05)

- **Motion (шаг 2):** `landing/js/motion.js` — IntersectionObserver fade/slide
  (36 целей), `translate` (не ломает повороты), stagger до 280 ms; hover-
  подчёркивания на nav/болях/заголовках; scroll-driven кинетика выделения
  цитаты (`animation-timeline: view()`). Форма исключена. При
  `prefers-reduced-motion` motion не активируется.
- **Mobile/perf/a11y (шаг 3):** axe — 0; Lighthouse mobile 93/100/81 (SEO 63 —
  намеренный `noindex`), desktop 98/100/81; исправлены контраст номеров шагов
  и тач-цели, overflow из-за sticker, `fetchpriority=high` у hero-preload.
  Overflow sweep 300–1480 — 0.
- **Дизайн:** бегущая строка удалена → статичная «бумажная лента» (3 записки +
  doodle); emoji болей → 5 inline SVG (unit 24×24, stroke 1.6); полароидные
  рамки для всех фото + розовые пластыри на hero/двух работах; меловая обводка
  попробована и удалена (выглядела плохо); подписи мастеров перенесены внутрь
  полароида на расширенное нижнее поле, шрифт Caveat. Форма и `booking.js`
  не менялись.
- **Сборка/деплой:** `build:landing` → **26 файлов** (+`js/motion.js`).
  Восстановлен `.github/workflows/pages.yml` (`actions/deploy-pages`); push в
  `main` по путям `landing/**` или workflow пересобирает и публикует `dist/`.
  Live Pages обновлён (run `47530658033`, commit `e02c0ef`).
- **Live-проверки:** `hero__marquee` 0, 5/5 SVG-стикеров, 3/3 пластыря,
  шрифты loaded, overflow 1440/500 нет; форма GET-флоу: 6 услуг → 3 мастера →
  7 дат → 12 слотов → контакты, submit `flex`, console errors 0.
- **API:** `/health` ок; `/api/services` после холодного старта 200 (иногда
  первый запрос 503); `POST /api/appointments` с Pages → **401**, т.к. на
  ревизии нет `WEB_BOOKING=true`; без `PUBLIC_ORIGINS` preflight не отвечает.
  Скрипт ревизии уже дополнен этими env.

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
- Лендинг: `web/` ушёл в тег; новый `landing/` v1.7 (D-32) собирается в
  `dist/` (26 файлов) и задеплоен на Pages workflow (D-34).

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
- Лендинг на Pages — сделан (D-34).
- **Prod (2026-12-05):** образы `lunula:h3` и `lunula:h4` собраны из `main`.
  Важно: `h2` не содержал кода web-booking, поэтому ревизия на нём давала
  `OPTIONS 404`/`POST 401`; после перехода на `h3` CORS и `source` заработали.
- Ревизия `bbao9ccqc1vq2sb7b84f` (`h3`): `OPTIONS → 204`, пустой `POST → 400`.
  Живая web-запись `AF83D162` (7 дек, Аня, «Классический маникюр») → `201`,
  `source:"web"`; имя искажено (`????`) из-за кодировки PowerShell — это артефакт
  теста, не приложения. Из Telegram создана `17488CB5` (25 дек 13:15) →
  `source:"telegram"`.
- Ревизия `bba6nqoolbghtmnhhi5o` (`h4`): в карточке CRM появилась строка
  «Дата визита» (`ДД.ММ.ГГГГ · ЧЧ:ММ`), заголовок карточки также переведён на
  `ДД.ММ.ГГГГ`. Диф `admin.js` — только эта правка (`moscowDateLabel` + строка).
- `setWebhook` обновлён новым секретом. Записи вне 14-дневного диапазона
  видны после расширения поля «По» (по умолчанию сегодня … +13 дней).

## Референсы (этап B, 2026-12-05)

- D-36: до 3 фото на запись, JPEG/PNG/WebP, клиент сжимает до ≤1280px и ≤1 МБ;
  сервер проверяет magic bytes и размер; хранение — `appointment_refs`
  (`appointmentId, idx, mime, size, bytes String, createdAt`).
- Точки загрузки: Mini App (после успеха, `initData`) и лендинг (после успеха,
  `refsToken` HMAC TTL 1 ч). Чат-фото боту не делаем.
- `booking.js`: только аддитивный `CustomEvent("lunula:booked")`; форма и шаги
  не тронуты; загрузчик — отдельный `landing/js/refs.js`.
- CRM: миниатюры в карточке (клик — оригинал); чтение только с сессией,
  `private, no-store`, `nosniff`; CORS разрешает `PUT`.
- Отмена/неявка удаляет все фото, запись остаётся. Проверено вживую: Mini App и
  сайт → миниатюры в CRM → отмена → фото исчезли, запись осталась.
- Тесты: `app` **50/50** (+3 по refs); `build:landing` — **33 файла**.

## Фото и стикеры (2026-12-05, шаги 1–2)

- Фото-набор расширен до 10: дубль `master-anya` в about заменён на
  `about-anya.webp` (подпись «в студии · тонкая линия»), дубль `work-paint`
  в bento — на `work-pause.webp`; в карточке мастера и галерее остались
  прежние кадры.
- 4 AI-generated стикера (`cat`, `bunny`, `fox`, `bear`) в
  `landing/img/stickers/`: белый фон удалён, альфа-канал, 256×256 WebP
  lossless. Расставлены в hero, bento-note, галерейной записке и
  booking-aside (`aria-hidden`); на ≤640px bunny/bear скрыты.
- Обработка фото: hero 1000×1250, остальные 900×1125, WebP q82; вес 42–78 КБ.
  Исходники 2K/1K в репозиторий не коммитятся.
- Кредиты/происхождение: `docs/PHOTO-CREDITS.md` (AI-generated, сторонних
  стоковых лицензий нет).
- Проверки: `build:landing` → **33 файла**; app **50/50**; proxy **5/5**;
  все 14 `<img>` (10 фото + 4 стикера) загружаются; overflow sweep 300–1480 →
  0 (`scrollWidth == clientWidth`; вне потока только skip-link/honeypot);
  шрифты `loaded`; axe 0 нарушений (1440/500; `incomplete`:
  `color-contrast`, `aria-prohibited-attr`); скриншоты 1440×9619 и 500×13545.

## Mesh-gradient Paper Shaders (2026-12-05, шаг 3)

- В `landing/` добавлен fluid-шейдер `mesh-gradient` поверх сливового градиента
  booking-секции, под контентом (референс владельца — мягкие цветовые пятна,
  а не полосы `waves`). Слой:
  `<div class="booking__mesh" data-shader="mesh" aria-hidden="true">`;
  контент остаётся в `.booking .wrap` (`position:relative; z-index:1`).
- `landing/js/mesh.js` — ES-модуль с guards: `[data-shader=mesh]`,
  `"WebGL2RenderingContext" in window`, `matchMedia("(min-width: 900px)")`,
  `!navigator.connection?.saveData`. Анимация со `speed=0.25`; при
  `prefers-reduced-motion: reduce` — `speed=0` (статичный кадр). При ошибке/без
  WebGL `target.hidden = true`, CSS-градиент остаётся.
- Uniforms: палитра `#6B4E71` / `#D4A5A5` / `#F5EDE466`, `distortion=0.6`,
  `swirl=0.35`, `grainMixer=0.12`; CSS `opacity:0.65`, `mask-image` с плавными
  краями, `pointer-events:none`.
- Vendored subset — `landing/js/vendor/paper-shaders/`: `shader-mount.js`,
  `vertex-shader.js`, `shader-sizing.js`, `shader-utils.js`,
  `get-shader-color-from-string.js`, `shaders/mesh-gradient.js`, `LICENSE`,
  `NOTICE`. `dist/index.js` не импортируется; только прямые динамические
  импорты. `get-shader-noise-texture.js` не нужен (шум процедурный).
- Лицензия: Paper Shaders 0.0.84, Apache-2.0,
  https://github.com/paper-design/shaders (LICENSE/NOTICE рядом с кодом).
- Проверки: `node --check` mesh.js; `build:landing` → **42 файла**;
  app **50/50**; proxy **5/5**; overflow 300–1480 → 0; axe 0 (1440/500);
  desktop — canvas есть, mobile <900px — canvas нет; no-WebGL — контейнер
  скрыт, градиент виден, ошибок нет; `booking.js` и разметка формы не менялись.
- Файлы: `landing/index.html`, `landing/css/landing.css`, `landing/js/mesh.js`,
  `landing/js/vendor/paper-shaders/*`, docs.

## Mini App в стиле лендинга (2026-12-05)

- Бот открывает `/mini-app/`; старый вид был на общих `tokens.css`
  (oxblood/bone/Golos). Добавлен отдельный слой
  `app/src/public/assets/mini-app-tokens.css` после `tokens.css` (по образцу
  D-35): cream/rose/plum, Playfair Display + Montserrat + Caveat, острые
  радиусы, тени. `tokens.css`, admin-токены и `app.js` не менялись.
- `mini-app/styles.css`: лёгкий landing-слой — бумажные fieldset-карточки,
  plum-кнопка с жёсткой тенью, plum-акценты, слоты. Разметка формы, id/name и
  логика не менялись.
- `<meta name="theme-color">` → `#f5ede4`.
- Проверки: app **50/50**; mini-app 390/500 — overflow 0, ошибок нет; axe
  фиксирует прежние label-замечания (`#service`, `#date`, `#master` —
  fieldset/legend без `label`, не связано с темой). Скриншоты 390/500.
- **Деплой выполнен:** образ `lunula:h7` (digest `sha256:8a1982…`), ревизия
  `bba031uap2u0smupt5hq` ACTIVE, env сохранён (секреты не перегенерированы);
  `/health` ok, `/mini-app/` → 200, theme-CSS 200; `/api/services` → 200 (6)
  после прогрева.

## Фикс webhook `/start` (2026-12-05)

- Симптом: бот не присылал кнопку Mini App на `/start`. Диагностика через
  `getWebhookInfo` (с VPS): webhook указывал на proxy-функцию
  `lunula-tg-webhook-proxy`, pending 3, `last_error_message: Connection timed
  out`.
- Причина 1: `TELEGRAM_WEBHOOK_SECRET` у версии функции не совпадал с env
  контейнера (функция отвечала 403). Создана новая версия функции
  `d4es9t314cvtvgg68e9f` с текущим секретом, timeout 20s; цепочка
  function → container проверена (200).
- Причина 2: Telegram не достукивался до `functions.yandexcloud.net`
  (`Connection timed out`, retry каждые ~30 с). Webhook переключён напрямую на
  `https://bbaeql16vgr6ak8jak7k.containers.yandexcloud.net/telegram/webhook`
  через relay-admin `setWebhook`; `drop_pending_updates=true`,
  `allowed_updates=[message,callback_query]`. Функция обновлена и остаётся
  fallback.
- Проверка: `getWebhookInfo` → url контейнера, `pending=0`, без `last_error`;
  тестовый `/start` через webhook → `{ok:true,replied:"start"}`.
- Доказательство: HANDOFF/PROCESS, relay `projects.json` (без значений),
  YC function version `d4es9t314cvtvgg68e9f`.

## Полиш (2026-12-05)

- `landing/js/refs.js`: после успешной отправки фото file picker (label)
  скрывается вместе с кнопкой; при reset (`[data-reset]`) — снова виден.
  Браузерный тест в headless Chrome: picker hidden after send, restored after
  reset, превью сохраняется.
- `app/src/public/admin.js`: добавлен `change`-обработчик `#filter-source`;
  фильтр «Источник» теперь применяется сразу, без кнопки «Обновить».
- Проверки: `node --check` refs.js/admin.js/mini-app app.js; app **50/50**;
  proxy **5/5**; `build:landing` → **33 файла**.

## Тестовые записи (2026-12-05)

- Отменены `AF83D162`, `17488CB5`, `8CD1B2DF`; у `8CD1B2DF` удалён 1 ref-файл.
- Проверено в YDB: статусы `cancelled`, `appointment_slots` — 0,
  `appointment_refs` — 0 всего, pending-напоминания → `skipped` (по 2 на запись).
- `C2E7D344` уже был `cancelled`; `4B3D1C2B` остаётся `completed` (визит прошёл),
  его не трогали.

## Следующий шаг

1. Шаг 3 выполнен: анимированный `mesh-gradient` в booking-секции, vendor
   subset локально (`landing/js/vendor/paper-shaders/`); `booking.js` и форма
   не менялись.
2. Ревизия `bba031uap2u0smupt5hq` (`lunula:h7`) ACTIVE: Mini App в теме
   лендинга; лендинг/mesh-gradient и refs-полиш live на Pages.
3. Открытых задач по дизайну нет; DB-записей для очистки не осталось.
4. Коммит/пуш текущих доков — только по явной просьбе.

## Скрипты и операции (шпаргалка)

- `scripts/deploy.ps1` — сборка и пуш образа в `cr.yandex` на VPS.
  Параметры: `-Tag`, `-RegistryId`, `-ImageName`, `-VpsHost`, `-SshKey`,
  `-AppDir`, `-DryRun`.

  ```powershell
  powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\deploy.ps1 `
    -Tag h6 -RegistryId crpas08h62b4vgfl7a23 -ImageName lunula `
    -VpsHost root@79.137.205.109 `
    -SshKey "$env:USERPROFILE\.ssh\lunula_deploy_ed25519"
  ```

  Внутри: `yc iam create-token` → `docker login` на VPS → `tar` → `scp` →
  `scripts/remote-build.sh` (`DOCKER_BUILDKIT=0 docker build/push`) → проверка
  тега в registry. IAM-токен обрезается, `remote-build.sh` читается без BOM:
  иначе `docker login` падал на CRLF/BOM. После сборки ревизия — только с
  `-Image ...:<новый-тег>` (дефолт `deploy-revision.ps1` — `h2`).

- `scripts/deploy-revision.ps1` — ревизия контейнера с env. Запускать
  **dot-source**, чтобы `$webhookSecret` остался в сессии:

  ```powershell
  cd C:\Users\alphastates\Desktop\projects\lunula
  . .\scripts\deploy-revision.ps1
  ```

  Спрашивает `TELEGRAM_CHAT_ID`, `ADMIN_LOGIN`, пароль (ввод скрыт); читает
  bot token и `signingSecret` из релея; генерирует `SESSION_SECRET` и
  `TELEGRAM_WEBHOOK_SECRET`; создаёт ревизию, разрешает публичный invoke,
  проверяет `/health`. Дополнительно выставляет `WEB_BOOKING=true` и
  `PUBLIC_ORIGINS` (по умолчанию `https://alphastatex.github.io`). Параметры:
  `-ContainerName`, `-Image`, `-ServiceAccountId`, `-YdbEndpoint`,
  `-YdbDatabase`, `-RelayBase`, `-MiniAppUrl`, `-PublicOrigins`, `-VpsHost`,
  `-SshKey`.

- `.github/workflows/pages.yml` — сборка `dist/` и деплой на GitHub Pages через
  `actions/deploy-pages`. Триггер: push в `main` по `landing/**`,
  `scripts/build-landing.mjs` или сам workflow; плюс `workflow_dispatch`.

- Локальный просмотр лендинга: `npm run build:landing; npm run preview:landing`
  → http://127.0.0.1:4173/ (смотрит `dist/`). В исходнике `landing/js/config.js`
  нет — он генерируется сборкой, поэтому открывать `landing/index.html`
  напрямую нельзя (форма покажет «Запись временно недоступна»).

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
- Лендинг: `landing/` v1.7, `dist/` — 42 файла, live Pages
  https://alphastatex.github.io/lunula/ (auto-deploy через workflow). Форма
  записи рабочая и не менялась; web-запись ждёт ревизию. Старый `web/` — в теге
  `legacy-cloudflare`.
- Домен контейнера по умолчанию — `containers.yandexcloud.net`.

## Правила

- Секреты только в env; значения не печатать.
- Не коммитить/пушить без явной просьбы.
- Живые CF-ресурсы не удалялись; не удалять без явного решения.
- Публичный репозиторий шаблона не создавать (test-admin D16).
