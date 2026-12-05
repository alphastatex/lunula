---
id: cloudflare-postmortem
authority: fact
scope: projects/lunula
status: active
last_verified: 2026-12-04
---

# POSTMORTEM — почему Cloudflare-схема не состоялась для LUNULA

> Формулировка: «Cloudflare плохой вообще» — неверна. Для LUNULA в РФ, без VPN,
> в целевой сети этот путь не сработал по конкретным причинам. Ниже — что
> ожидали, что произошло, что было ошибкой решения, а что ограничением платформы.
> У каждого факта — источник; без доказательства — `hypothesis`.

## 1. Что ожидали

- Один Cloudflare Worker: статика + JSON API + админка + Mini App в одном origin.
- D1 как реляционное хранилище слотов; `db.batch` + PK дают атомарную бронь.
- Turnstile как anti-bot без своей инфраструктуры.
- R2/KV для приватных референсов.
- HTTPS, cron и деплой «из коробки», без VPS и без администрирования.

Источник: `PROJECT.md:16`, `DECISIONS.md` D-02, D-11, D-15, D-18.

## 2. Что реально произошло (хронология)

| Дата | Событие | Доказательство |
|---|---|---|
| 2026-12-01 | Worker+D1 задеплоены, смоук API/админки прошёл | `CHANGELOG.md:218-232` |
| 2026-12-01 | PBKDF2 > 100000 отклоняется WebCrypto Workers → прод-логин 500 | `DECISIONS.md:120-130` |
| 2026-12-02 | Telegram: webhook через Worker, уведомление и напоминание проверены | `CHANGELOG.md:199-216` |
| 2026-12-02 | Turnstile включили — в Telegram webview скрипт CF не загрузился, все записи 403 → выключили | `DECISIONS.md:166-179` |
| 2026-12-02 | R2 требует карту → референсы на KV | `DECISIONS.md:181-193` |
| 2026-12-02 | `*.workers.dev` в РФ: крупные ответы обрываются, страницы висят; статику увели на Pages | `CHANGELOG.md:15-20,47-61`, D-21 |
| 2026-12-02 | Pages↔Worker cross-origin: CORS, Origin, Bearer вместо cookie; серия регрессий и откатов | `CHANGELOG.md:32-46`, `DECISIONS.md:205-224` |
| 2026-12-04 | Рабочее дерево содержит незакоммиченные транспортные правки | `git status`, diff |

## 3. Симптомы и подтверждения

### 3.1 Сеть РФ и `*.workers.dev`

- Chromium в целевой сети «висит» на `*.workers.dev` (включая `/api/health` и
  соседние proxy-воркеры), при этом `curl` по IPv4 получает `200`.
- Крупные ответы обрываются: `base.css` 4 КБ — таймаут, gzip 1.4 КБ — `200`.
- Страница с Worker не открывается, поэтому статику перенесли на GitHub Pages,
  а Worker оставили только под JSON API.
- Даже это не гарантирует мобильный Telegram: если `workers.dev` недоступен
  из webview, нужен custom domain Worker (не `*.workers.dev`), который так и не
  был настроен.

Статус: fact (`CHANGELOG.md:15-20`, D-21 `DECISIONS.md:216-224`). Точный порог
размера и причина (DPI/троттлинг/маршрут) — `hypothesis`, измерений пакетов нет.

### 3.2 Turnstile

Скрипт `challenges.cloudflare.com` не загружался в Telegram webview/целевой сети
(с рабочего ПК тот же URL отдавал `200`). При включённом секрете все записи
получали `403`. Anti-bot не стоил потери записи — проверку выключили.

Статус: fact (`DECISIONS.md:166-179`, `QA.md:111-113`).

### 3.3 Хранение

R2 требовал способ оплаты, недоступный в РФ → референсы перевели на приватный KV.
KV free tier (~1000 записей/сутки, 1 ГБ) и eventual consistency — приемлемо для
демо, но это ещё один CF-зависимый слой.

Статус: fact (`DECISIONS.md:181-193`).

### 3.4 Webhook / доставка

LUNULA ставит webhook на Worker и вызывает Bot API из Worker (D-17). Прямая
доставка Telegram → `workers.dev` в LUNULA отдельно не измерялась; в test-admin
подтверждено, что прямой egress YC → Telegram в РФ блокируется, а Telegram не
доходит до `containers.yandexcloud.net` без function proxy.

- Для LUNULA: `hypothesis`/`needs verification`, отдельного `getWebhookInfo`
  с `last_error_message` в репозитории нет.
- Для test-admin: fact (`docs/SYSTEM.md:119-135`, `docs/PLAYBOOK.md:221-243`).

### 3.5 Админка / CRM

Админка изначально проектировалась same-origin с cookie `SameSite=Strict`.
После переезда статики на Pages cookie перестала работать cross-origin →
пришлось вводить `Authorization: Bearer` + `SameSite=None` фолбэк + отражение
Origin в CORS. Это не баг CRM, а следствие разъезда origin'ов, вызванного
сетевой проблемой CF.

Статус: fact (diff `worker/src/lib/admin-guard.js`, `http.js`; D-21).

## 4. Почему метод не состоялся

| Причина | Что именно | Ошибка решения или ограничение платформы |
|---|---|---|
| Сеть РФ / `workers.dev` | страницы и крупные ответы недоступны | ограничение среды + ошибочный выбор `workers.dev` как прод-домена |
| Turnstile | скрипт CF не грузится в webview | ограничение платформы в этой сети |
| R2 | нужна карта | ограничение аккаунта/региона |
| D1 | PBKDF2-лимит WebCrypto, отсутствие части SQL-удобств | ограничение платформы; обошли снижением итераций |
| Разъезд origin'ов | static на Pages, API на Worker → CORS/cookie/Bearer | ошибочная архитектурная реакция (можно было сразу custom domain) |
| Эксплуатация | ручной деплой, непрозрачные таймауты, «вечные скелетоны» | ограничение + недооценка диагностики |
| Серия откатов | рабочие версии терялись при экспериментах со статикой | ошибочный процесс (нет жёсткой legacy-точки и стопа) |

## 5. Ошибочное решение vs ограничение платформы

**Ошибочные решения LUNULA:**
- Полагаться на `*.workers.dev` как на прод-домен для РФ-аудитории.
- Смешивать статику и API на разных origin'ах без заранее продуманной
  CORS/сессионной модели.
- Включать Turnstile, не проверив загрузку скрипта в целевом клиенте.
- Много итераций «статику туда-обратно» без фиксации рабочего baseline.

**Ограничения платформы/среды:**
- Недоступность/обрыв `workers.dev` в сети РФ.
- Недоступность `challenges.cloudflare.com` в Telegram webview.
- Требование карты для R2.
- Лимит PBKDF2 в WebCrypto Workers.
- Сетевой блок Telegram (подтверждён в test-admin; для LUNULA — вероятный).

## 6. Что сохраняем

- UX и визуал лендинга (editorial, токены, self-host шрифты).
- Логику слотов: 15-мин сетка, буфер 15, сервер — источник истины, `409` на конфликт.
- Модель данных: услуги, мастера, график, блокировки, клиенты, записи, референсы.
- CRM-сценарии: календарь, статусы, отмена освобождает слот, напоминания.
- Telegram-сценарии: `/start`, Mini App, callback-кнопки, уведомление владельцу.
- Идею приватных референсов к записи (до 3 фото).

## 7. Что меняем

| Область | Было (CF) | Станет (test-admin) |
|---|---|---|
| Транспорт API | Worker routes | Fastify в YC Serverless Container |
| Хранение | D1 | YDB (или чистый старт) |
| Статика | Worker + Pages + redirects | статика из приложения (`/admin/`, `/mini-app/`) |
| Bot API | прямой вызов из Worker | relay вне РФ (HMAC) |
| Webhook | Worker endpoint | прямой URL контейнера, при таймауте — YC Function proxy |
| Anti-bot | Turnstile | решение проекта (серверная валидация + initData; Turnstile не тащим) |
| Секреты | `wrangler secret` | env ревизии + карта релея + env функции |
| Деплой | wrangler вручную | Docker → `cr.yandex` → ревизия |

Источник шаблона: `test-admin-template/README.md`, `test-admin/docs/SYSTEM.md`,
`test-admin/docs/PLAYBOOK.md`.

## 8. Уроки: в шаблон vs в LUNULA

**В шаблон (обобщённое):**
- «Cloudflare вне критического пути» как решение (test-admin D5).
- Telegram через модуль с `baseUrl` (D4), relay вне РФ (D7, D13).
- Webhook: сначала прямой, при таймауте — function proxy, секрет в трёх местах.
- BotFather: Mini App включён и кнопка меню настроена, иначе `/start` молчит.
- Никакой памяти процесса на serverless; холодный старт → `503`, не терять заявки.

**В LUNULA (специфика):**
- Слоты, буфер, `appointment_slots`, `409`, CRM-статусы, напоминания 24ч/2ч,
  референсы до 3 фото, бренд и визуал.

## 9. Источники

- `CHANGELOG.md` (записи 2026-12-02 о транспорте, откатах, Telegram, Turnstile).
- `DECISIONS.md` D-16 (PBKDF2), D-17 (Telegram через Worker), D-18/D-19 (Turnstile),
  D-20 (KV), D-21 (Pages+API+Bearer).
- `QA.md` (прод-факты, Turnstile, лимиты).
- `worker/src/index.js:304-310` (редирект на Pages).
- Незакоммиченный diff `worker/src/lib/http.js`, `admin-guard.js`,
  `web/js/admin/api.js`; `tests/unit/host-transport.test.js`.
- test-admin: `docs/SYSTEM.md`, `docs/PLAYBOOK.md` §5/§9, `DECISIONS.md` D5/D7/D13-D16.

## 10. Что НЕ утверждаем

- Не утверждаем, что Cloudflare не подходит никому.
- Не утверждаем, что причина именно DPI: сетевой механизм — `hypothesis`.
- Не утверждаем, что в LUNULA были реальные клиентские ПД: не проверено
  (`docs/AUDIT-LUNULA.md` §7).
