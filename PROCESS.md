---
id: process-lunula
authority: fact
scope: projects/lunula
status: active
last_verified: 2026-12-05
---

# PROCESS — журнал шагов

Формат: шаг → что сделано → результат → где споткнулись → доказательство.
Только факты; план — в `docs/MIGRATION-PLAN.md`.

## 2026-12-04 — аудит и планирование миграции

1. **Инвентаризация репозитория.**
   - Проверены ветки, теги, remotes, рабочее дерево, тесты.
   - Факт: HEAD `f84b08d`, грязное дерево (8 M + 4 untracked), `npm test` 74/74.
2. **Аудит Cloudflare.**
   - Worker routes, D1-схема, Turnstile, Pages/DNS, wrangler, deploy, CI, env-имена.
   - Результат: `docs/AUDIT-LUNULA.md`.
3. **Постмортем.**
   - Симптомы и даты из `CHANGELOG.md`/`DECISIONS.md`, разбор «ошибка решения vs
     ограничение платформы».
   - Результат: `docs/CLOUDFLARE-POSTMORTEM.md`.
4. **План миграции.**
   - Матрица, parity, данные, секреты (имена), webhook, откат, порядок, DoD.
   - Результат: `docs/MIGRATION-PLAN.md`.
5. **Документы состояния.**
   - Созданы `HANDOFF.md`, `PROCESS.md`, `WINS.md`; добавлено D-22 (`proposed`).

**Где споткнулись / что учесть:**
- В репозитории не было `docs/`, `HANDOFF.md`, `PROCESS.md`, `WINS.md` — созданы.
- Рабочее дерево грязное: транспортные правки (Bearer/CORS/redirect) не закоммичены;
  при миграции их нельзя потерять или смешать с новой реализацией.
- Прод-данные D1 и username бота не проверялись (нет доступа) — помечены
  `needs verification`, не выданы за факт.

**Дальше:** ждём подтверждения плана владельцем. Разрушительные шаги не начаты.

## 2026-12-04 — внедрение шаблона (локально)

Владелец: «принято, начинай». Решения по умолчанию: чистый старт, лендинг на
Pages, домен контейнера `containers.yandexcloud.net`.

1. **Точка возврата.** `git tag legacy-cloudflare` → `f84b08d`.
2. **Каркас.** Скопированы `app/`, `functions/tg-webhook-proxy/`,
   `scripts/deploy.ps1`, `scripts/remote-build.sh`, `.github/workflows/ci.yml`.
   Брендовые `README.md`/`AGENTS.md` не перезаписывались.
3. **Домен LUNULA.** `app/src/lunula/`: time (Москва, 15 мин), slots (буфер 15),
   status (матрица переходов), reminders (24ч/2ч), seed (3 мастера, 6 услуг),
   errors.
4. **Repository.** `memory` — полный домен (услуги, мастера, слоты, записи,
   график, блокировки, напоминания, идемпотентность, 409). `ydb` — тот же
   интерфейс; локально не проверялся.
5. **Маршруты.** Публичная запись/availability/мои записи/отмена; админ-CRM;
   reminders-run. Webhook: `/start`, callback confirm/cancel, заявка из сообщения.
6. **UI.** Mini App: выбор услуги → мастер → дата → слот → контакты. Админка:
   «Записи», «График», «Блокировки». LUNULA-токены, Lora/Golos Text.
7. **Проверки.** `app` 41/41, proxy 5/5; локальный смоук `/health`, `/admin/`,
   `/mini-app/`, 201/409, админ-логин и статус, 401 без сессии.

**Где споткнулись / что осталось:**
- Seed графиков сначала писался без `masterSlug` → availability была пустой;
  исправлено раскрытием графика на каждого мастера.
- YDB-адаптер нельзя проверить без YDB; помечен `needs verification in YC`.
- Референсы в новом app/ пока не портированы (позже вынесены за MVP — D-23).
- Cloudflare и живые ресурсы не удалялись.

## 2026-12-05 — H: YDB и каркас YC (in progress)

1. **YDB.** Создана `lunula-db` (serverless, free tier), получены endpoint и
   database path. Seed: 6 услуг, 3 мастера, 15 связей, график Пн–Сб.
2. **Проверка адаптера.** На реальной YDB прогнаны availability, booking,
   idempotency, конфликт `409`, отмена, статусы; `/health` отдал
   `repository:"ydb"`, `ydbReady:true`.
3. **Баг адаптера.** `Promise.all` с запросами в одной YDB-сессии давал
   `There's another active operation in the session`. Заменено на
   последовательные вызовы в `fetchAppointment`, `listAppointmentsByUser`,
   `listAdminAppointments`.
4. **HTTP-поток.** Локальный сервер с `REPOSITORY=ydb` прошёл booking `201`,
   повтор `200`, конфликт `409`, cancel, пустые «мои записи».
5. **YC-каркас.** Созданы контейнер `lunula`, SA `lunula-runner`, роли
   `ydb.editor` на БД и `container-registry.images.puller` на registry.
6. **Доступ к VPS.** Root-пароль использован один раз, чтобы добавить
   deploy-ключ `~/.ssh/lunula_deploy_ed25519` в `authorized_keys`; дальше —
   вход по ключу. `scripts/deploy.ps1` получил `-SshKey`.
7. **Образ.** `lunula:h1` собран на Aeza VPS и запушен в
   `cr.yandex/crpas08h62b4vgfl7a23/lunula:h1`;
   digest `sha256:09b07c40468b1257ae7b90887ca0abdcdd769f1ca8854ccfa1c152ac1fd4128d`.
8. **Документация способа.** Добавлен в `_ai/facts/deploys.md`,
   `test-admin-template/README.md`, `test-admin/docs/PLAYBOOK.md`; `-SshKey`
   поддержан в шаблонном и эталонном `deploy.ps1`.
9. **Ревизия контейнера.** `scripts/deploy-revision.ps1` (dot-source) создал
   ревизию `bbagirsc5s5csnkk4rub` с env; `/health` →
   `repository:"ydb"`, `ydbReady:true`; публичный invoke разрешён.
10. **Релей.** Проект `lunula` добавлен в `projects.json` со своим
    `signingSecret` и `allowedMethods`; loopback `getMe` → `ok:true`,
    бот `@lunula_studio_bot`.
11. **Webhook.** Прямой URL контейнера дал `Connection timed out` и рост
    pending; создана отдельная функция `lunula-tg-webhook-proxy`
    (`d4ekegshnhcoj6ji2ku3`, версия `d4ek37s008cughdb4u4b`), webhook
    переключён на неё: `pending: 0`.
12. **E2E.** `/start` ответил кнопкой; запись из Mini App `D2186E27`
    (8 декабря 11:15, Марго) попала в YDB как `pending`, владельцу пришло
    уведомление, напоминания `remind24`/`remind2` — `pending`.
13. **Первый запуск шага 2.** Длинный heredoc через SSH на Windows-консоли
    сломался на `PY` (CRLF); заменено на base64-передачу Python в
    `scripts/deploy-revision.ps1`.
14. **CSS админки.** Вкладки и логин не скрывались, потому что
    `.panel { display: grid; }` перебивал `[hidden]`. Добавлено
    `[hidden] { display: none !important; }`, собран `lunula:h2`; ревизия
    `bbamgldb5sb0so9fbrc0`, вкладки и скрытие логина работают.
15. **I.1 и I.2 закрыты.**
    - I.1: владелец обновил `/admin/` (Ctrl+F5), подтвердил переключение вкладок
      «График»/«Блокировки» и скрытие формы логина после входа.
    - I.2: контролируемый тест отправки — в YDB добавлена одна временная
      `due`-строка `notification` (kind `remind24`) к записи `D2186E27`, затем
      `POST /api/admin/reminders/run` под админ-сессией (cookie подписан
      существующим `SESSION_SECRET`; секреты не печатались). Результат:
      `due:1, sent:1, skipped:0, failed:0`, строка → `status:"sent"`, сообщение
      пришло в Telegram. Тестовая строка удалена; исходные `remind24`/`remind2`
      остались `pending` с прежними `scheduledAt`.
    - Побочно: первый `reminders/run` на холодном контейнере вернул
      `503 repository starting`; после прогрева `/health` → `ydbReady:true`,
      повтор → `200`. Cold start воспроизведён и не потерял данные.
16. **I закрыт, референсы вынесены.** Владелец выбрал вариант «отложить
    референсы за MVP» — зафиксировано решением D-23: в новом `app/` фичи нет,
    реализуется отдельным этапом после G (предпочтительно YDB blob). Parity
    обновлён, I закрыт, следующий этап — G.
17. **G: Cloudflare удалён из main.**
    - Сохранены CF-транспортные правки: `docs/legacy-cf-transport.patch`
      (9 файлов, `git diff` на `f84b08d`) + копия untracked
      `docs/legacy-cf/host-transport.test.js`.
    - Удалены `worker/`, `web/`, `wrangler.toml`, D1-миграции, Vitest/Playwright,
      Turnstile, корневые `package.json`/`package-lock.json`, `vitest.config.js`,
      `playwright.config.js`, `jsconfig.json`, `tests/`, `scripts/build.mjs`,
      `admin-user.mjs`, `check-wrangler.mjs`, `.dev.vars.example`,
      `.github/workflows/pages.yml`.
    - Переписан `README.md` под новый путь; `AGENTS.md` очищен от legacy-команд.
    - Проверка после удаления: `app` 41/41, proxy 5/5; в `app/`/`functions/` нет
      CF-зависимостей. Тег `legacy-cloudflare` и живые CF-ресурсы не тронуты.
    - Открыто: лендинг (исходник `web/` ушёл в тег; Pages-версия — последний
      деплой).
18. **Web-booking, шаг 1 (API + источник).**
    - Решение D-24: web-запись из браузера при `WEB_BOOKING=true`; источник
      `source` (`web`/`telegram`) вычисляет сервер; Turnstile не используем.
    - `appointments.source` в YDB (схема + идемпотентный `ALTER TABLE`),
      memory-репозиторий, `createAppointment(input.source)`, сериализация;
      старые строки выводят источник из `telegramUserId`.
    - `resolveIdentity`: валидный `initData` → `telegram`; нет `initData` и
      `WEB_BOOKING=true` → `web`; невалидный `initData` → `401`; без флага → `401`.
    - CORS для публичного API по `PUBLIC_ORIGINS` (хук без новой зависимости),
      preflight `204`; админка same-origin.
    - Админка: фильтр «Источник» + поле в карточке; `?source=` валидируется.
    - Тесты: `app` **47/47** (+6). Env-имена в `app/env.example`.

**Где споткнулись / блокеры:**
- Для серии ssh/scp root-пароль неудобен и небезопасен; он использован только
  один раз для установки deploy-ключа.
- Прямой webhook Telegram → `containers.yandexcloud.net` не работает; нужен
  function proxy. `last_error` в `getWebhookInfo` остался историческим, но
  после него `/start` дошёл, pending=0.
- Холодный старт контейнера даёт `503 repository starting` на первом запросе
  (в т.ч. для `reminders/run`); повтор после прогрева проходит.
- G: лендинг-исходник удалён из main вместе с `web/`; текущая Pages-версия
  остаётся последним деплоем, судьба лендинга — открытый вопрос.
- Референсы вынесены за MVP (D-23); следующий этап — лендинг на Pages и деплой
  web-booking (шаги 2–3).
- `app` 47/47 и proxy 5/5 остаются зелёными после правки YDB-адаптера и G.

## 2026-12-05 — лендинг: wireframe вместо дизайна (D-31)

1. **Запрос владельца.** Дизайн «совсем мимо»; нужна продающая структура под
   реальные боли, форму записи оставить, визуальный дизайн убрать.
2. **Сделано.**
   - `landing/` переведён в ч/б wireframe; структура: оффер → боли →
     доказательства → услуги/цены → как проходит → мастера → форма записи →
     FAQ → контакты.
   - Форма записи сохранена; E2E локально (memory): услуга → мастер → дата →
     слот → контакты → success, console errors 0.
   - Удалены дизайн-код/ассеты: `base.css`, `landing.css`, `hero.js`, `img/`,
     `landing/preview/`, дизайн-скрипты; Three.js убран из landing.
   - `tokens.css` возвращён к app-минимуму (Lora/Golos); `build:landing` → 6
     файлов без шрифтов/картинок/vendor.
3. **Результат.** `app` 47/47, proxy 5/5; `build:landing` 6 файлов; форма
   записи проходит сквозной сценарий.
4. **Где споткнулись.** Живой API из локального превью не прошёл CORS/сеть;
   для E2E поднимали локальный app (`WEB_BOOKING=true`, `PUBLIC_ORIGINS`).
5. **Доказательство.** D-31, CHANGELOG v1.6, `landing/`,
   `scripts/build-landing.mjs`.

## 2026-12-05 — лендинг v1.7: anti-grid brutalism × beauty (шаг 1)

1. **Запрос владельца.** Гибрид: 6 секций брифа + боли/доказательства/FAQ;
   форма записи работает 100% и не меняется; статичная таблица услуг удаляется
   (дублирует шаг выбора услуги).
2. **Фундамент.**
   - Вернул 8 CC0-фото и Montserrat из `HEAD`; скачал Playfair Display и Caveat
     (OFL, woff2, cyrillic + latin); landing-токены — `landing/assets/tokens.css`.
   - `scripts/build-landing.mjs` копирует `assets/` и `img/`; сборка 25 файлов.
3. **Структура/дизайн.**
   - `index.html` переписан: hero, боли, bento-доказательства, галерея,
     о студии + мастера + шаги, отзывы, запись + FAQ, контакты.
   - Hero: CSS scroll-driven кинетика акцента, фото за рамками, frosted CTA
     поверх фото, doodle, sticker. Галерея: контролируемый overlap, grain,
     frosted-подписи, handwritten-звёзды. Отзывы: разная высота, аватары за
     краями, frosted, рукописные подписи.
   - Форма записи и `booking.js` не менялись; `wireframe.css` удалён.
4. **Проверки.**
   - `npm test` — app 47/47, proxy 5/5; `build:landing` — 25 файлов.
   - Smoke desktop/mobile (iframe 1440/500): 1×h1, 7×h2, 12×h3, нет дублей id,
     14 form-хуков, 3/3 поля контактов, submit `flex`, шрифты loaded, 10
     изображений с alt; `scrollWidth == clientWidth` (500/1440).
   - Контраст: cream/plum 6.13, ink/cream 13.60, ink/rose 7.30; `ink-soft` на
     rose заменён на ink.
   - Browser E2E против локального app (`memory`, `WEB_BOOKING=true`,
     `PUBLIC_ORIGINS=http://127.0.0.1:4173`): 6 услуг → 3 мастера → 7 дат →
     слот 16:30 → контакты → success, код `3B223B83`, `RESULT: PASS`.
5. **Где споткнулись.**
   - Chrome headless имеет минимальную ширину окна: мобильные скриншоты
     пришлось снимать через iframe 500 px; hash-навигация со smooth-scroll дала
     пустые кадры — заменил на preview-iframe с `scrollTo`.
   - HTML `height` у фото перебивал `aspect-ratio`; добавлен `height:auto` для
     портретов, иначе about разрастался до 3000 px.
   - Первые сборки обрывались пайпом `Select-Object -First`, dist оставался
     старым; проверка — сравнение хешей CSS.
6. **Доказательство.** D-32, CHANGELOG v1.7, `landing/`,
   `landing/assets/`, `scripts/build-landing.mjs`.

## 2026-12-05 — фото-сет: AI-генерация и оптимизация

1. **Запрос владельца.** Заменить 8 фото на единый набор; генерация — Nano
   Banana, 1K/2K; рамки и подписи не трогать.
2. **Подготовка.** Собраны 8 самодостаточных промптов (hero, 3 мастера,
   4 работы) с общей палитрой cream/rose/plum, 4:5, warm editorial beauty,
   без текста/watermark; рекомендованы 2K для hero/мастеров и 1K для работ.
3. **Интеграция.** Владелец заменил `.webp`-файлы. Исходники 1856×2304
   (один 2048×2048) были 5.9–6.7 МБ; обработаны локально Python/Pillow:
   кроп 4:5, hero 1000×1250, остальные 900×1125, WebP q82, metadata stripped.
   Итог — 44–77 КБ на файл; исходники сохранены вне репозитория.
4. **Кредиты.** `docs/PHOTO-CREDITS.md` переписан: AI-generated demo content,
   Nano Banana (Gemini), синтетические модели, сторонних стоковых лицензий нет
   (D-25).
5. **Проверки.** `build:landing` → 27 файлов; app 50/50; proxy 5/5; все 10
   `<img>` загружаются (lazy догружены скроллом); overflow 300/360/390/500/
   768/1024/1440/1480 → 0 (`scrollWidth == clientWidth`; вне потока только
   skip-link/honeypot); шрифты loaded; axe 0 нарушений на 1440/500
   (`incomplete`: `color-contrast`, `aria-prohibited-attr`); скриншоты
   1440×9619 и 500×13545.
6. **Где споткнулись.** Без `sharp`/`magick`/`cwebp` для WebP использован
   локальный Python/Pillow — без добавления зависимостей в проект. Full-page
   скриншот сначала не догружал lazy-фото; добавлен проход скролла перед
   захватом.
7. **Доказательство.** `landing/img/photos/*.webp`, `docs/PHOTO-CREDITS.md`,
   `dist/`, `HANDOFF.md`.

## 2026-12-05 — полиш: refs picker и фильтр источника

1. **Refs picker.** `landing/js/refs.js`: после успешной отправки скрывается
   label file picker (не только input), кнопка отправки скрыта; при reset
   picker снова виден, превью очищаются. Мини-правка без изменения формы.
2. **Фильтр источника.** В `app/src/public/admin.js` добавлен
   `change`-обработчик `#filter-source`; фильтр «Источник» применяется сразу.
3. **Проверки.** `node --check` refs.js, admin.js, mini-app/app.js — ок;
   app 50/50; proxy 5/5; `build:landing` — 27 файлов. Headless Chrome:
   `lunula:booked` → выбор файла → успешная отправка (fetch замокан) →
   `pickerHidden:true`, `sendHidden:true`, статус «Фото отправлены»;
   reset → `pickerHidden:false`, `boxHidden:true`.
4. **Доказательство.** `landing/js/refs.js`, `app/src/public/admin.js`,
   `dist/`, `HANDOFF.md`.

## 2026-12-05 — очистка тестовых записей

1. **Запрос владельца.** Отменить `AF83D162`, `17488CB5`, `8CD1B2DF` и
   последние refs-тесты; фото при отмене удаляются.
2. **Доступ.** Админ-сессии/пароля локально нет; использован `yc` +
   `ydb-sdk` с временным IAM-токеном (значения не печатались). Сначала
   read-only инвентаризация: найдено 10 записей, 1 ref-строка у `8CD1B2DF`.
3. **Dry-run.** Проверены статусы и будущие слоты: `AF83D162` confirmed/web,
   `17488CB5` confirmed/telegram, `8CD1B2DF` pending/web + 1 ref; все
   подходят под отмену.
4. **Отмена.** Для каждой записи выполнены те же шаги, что в
   `cancelAppointment`: `status=cancelled`, `updatedAt`, удаление
   `appointment_slots`, pending-`notifications` → `skipped`, удаление
   `appointment_refs`.
5. **Проверка.** Все три — `cancelled`; слотов 0; refs 0 (таблица пуста);
   уведомления `skipped` по 2 на запись. `C2E7D344` уже был cancelled,
   `4B3D1C2B` остаётся completed — не трогали.
6. **Доказательство.** YDB-выгрузка до/после; `HANDOFF.md`.
7. **Деплой admin-фикса.** Собран и запушен `lunula:h6`
   (`sha256:174a48b5755890542271dbb3776afcb3175ff2ade3817551c71e30083e680e53`),
   ревизия `bbagi2n31n67v5v4bqk3` ACTIVE. Владелец подтвердил в `/admin/`:
   фильтр «Источник» применяется сразу; тестовые записи — «отменена».
   `/health` → `ydb`, `/admin/` → 200.

## 2026-12-05 — фото v2 и стикеры (шаги 1–2)

1. **Дубли фото.** `master-anya` в about заменён на `about-anya` (подпись
   «в студии · тонкая линия»), `work-paint` в bento — на `work-pause`;
   карточка мастера и галерея остались на прежних кадрах.
2. **Стикеры.** Владелец сгенерировал 4 PNG 1024×1024 на белом фоне.
   Обработка Pillow: flood-fill белого фона, альфа-канал, trim + padding,
   ресайз 256×256, WebP lossless; лис слегка приглушён по насыщенности.
   Расстановка: cat → hero, bunny → bento-note, fox → галерейная записка,
   bear → booking-aside; все `aria-hidden`, `pointer-events:none`.
3. **CSS.** Первый прогон показал, что `.work img` растягивает лису на всю
   записку; добавлен более специфичный `.work .sticker-art` с фиксированной
   шириной и `object-fit: contain`. На ≤640px bunny/bear скрыты.
4. **Проверки.** `build:landing` → **33 файла**; app 50/50; proxy 5/5;
   14 `<img>` загружаются; overflow 300–1480 → 0 (вне потока только
   skip-link/honeypot); axe 0 на 1440/500; скриншоты 1440×9619 и 500×13545;
   crops стикеров проверены визуально.
5. **Доказательство.** `landing/img/photos/*`, `landing/img/stickers/*`,
   `landing/index.html`, `landing/css/landing.css`, `docs/PHOTO-CREDITS.md`,
   `HANDOFF.md`.

## 2026-12-05 — mesh-gradient Paper Shaders в booking (шаг 3)

1. **Vendor.** Из `_ai/skills/paper-shaders/vendor/paper-shaders/` скопирован
   только нужный subset в `landing/js/vendor/paper-shaders/`: `shader-mount.js`,
   `vertex-shader.js`, `shader-sizing.js`, `shader-utils.js`,
   `get-shader-color-from-string.js`, `shaders/mesh-gradient.js`, `LICENSE`,
   `NOTICE`. Source maps и `.d.ts` не копировались; `dist/index.js` не
   импортируется. `get-shader-noise-texture.js` не понадобился.
2. **Модуль.** `landing/js/mesh.js`: dynamic `import()` после guards
   (`WebGL2RenderingContext`, `min-width:900px`, `saveData`), `try/catch` с
   `target.hidden = true`. Шейдер `mesh-gradient` анимированный (u_time):
   `speed=0.25`, при `prefers-reduced-motion: reduce` — `speed=0` (статичный
   кадр). Первый вариант `waves` не совпал с референсом (полосы вместо fluid),
   поэтому заменён на `mesh-gradient`.
3. **Разметка/CSS.** Внутри `section.booking` добавлен пустой слой
   `.booking__mesh[data-shader=mesh][aria-hidden=true]`; контент остался в
   `.wrap`. CSS: absolute/inset/z-index 0, `pointer-events:none`,
   `opacity:0.65`, `mask-image` с плавными краями; у `.booking` —
   `isolation:isolate`. `.booking .wrap` уже имел `position:relative; z-index:1`.
   Форма, её id/name/классы/шаги и `landing/js/booking.js` не менялись.
4. **Проверки.** `node --check landing/js/mesh.js`; `build:landing` →
   **42 файла**; app **50/50**; proxy **5/5**; overflow 300/360/390/500/768/
   1024/1440/1480 → 0; axe 0 (1440/500); desktop — canvas и `speed=0.25`,
   mobile — нет canvas; no-WebGL — контейнер скрыт, градиент виден, ошибок нет.
5. **Доказательство.** `landing/index.html`, `landing/css/landing.css`,
   `landing/js/mesh.js`, `landing/js/vendor/paper-shaders/*`,
   `HANDOFF.md`, `DECISIONS.md` (D-37), `CHANGELOG.md`.

## 2026-12-05 — Mini App в визуальном языке лендинга

1. **Причина.** Кнопка бота открывает `/mini-app/`, который был на общих
   `tokens.css` (oxblood/bone/Golos) и выглядел как старый бордовый дизайн.
2. **Токены.** Добавлен `app/src/public/assets/mini-app-tokens.css` после
   `tokens.css` (паттерн D-35): cream/rose/plum, Playfair Display/Montserrat/
   Caveat, острые радиусы, тени. `tokens.css`, `admin-tokens.css` и
   `mini-app/app.js` не менялись.
3. **Компоненты.** В `mini-app/styles.css` добавлен landing-слой: fieldset
   как бумажные карточки, plum-кнопка с жёсткой тенью, plum-акценты, слоты.
   Разметка, id/name, шаги и логика формы не менялись.
4. **Мета.** `theme-color` → `#f5ede4`.
5. **Проверки.** app **50/50**; 390/500 — overflow 0, ошибок нет; axe — те же
   label-замечания, что были до темы (`#service`, `#date`, `#master`), не
   связаны с цветами/типографикой.
6. **Деплой.** Mini App в контейнере: нужен новый образ + ревизия
   (`deploy.ps1` → `deploy-revision.ps1`); пуш в `main` обновляет только
   landing/Pages.
7. **Доказательство.** `app/src/public/assets/mini-app-tokens.css`,
   `app/src/public/mini-app/index.html`, `app/src/public/mini-app/styles.css`,
   `HANDOFF.md`, `DECISIONS.md` (D-38), `CHANGELOG.md`.
