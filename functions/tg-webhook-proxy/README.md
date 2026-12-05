# tg-webhook-proxy

Опциональная Yandex Cloud Function: принимает Telegram webhook и пересылает его в приложение.
Нужна, если Telegram стабильно не доходит до `containers.yandexcloud.net`
(`pending_update_count` растёт, `last_error_message: Connection timed out`), хотя контейнер
снаружи отвечает и `functions.yandexcloud.net` работает.

## Что проверяет

- Метод только `POST`.
- Заголовок `X-Telegram-Bot-Api-Secret-Token` совпадает с `TELEGRAM_WEBHOOK_SECRET`.
- Пересылает тело на `TARGET_URL` с тем же заголовком.
- Ошибка контейнера → `502`, чтобы Telegram повторил апдейт.

## Env функции

| Имя | Значение |
|---|---|
| `TARGET_URL` | публичный URL приложения: `https://<CONTAINER_HOST>/telegram/webhook` |
| `TELEGRAM_WEBHOOK_SECRET` | тот же секрет, что в `setWebhook` и env приложения |

## Локальные тесты

```powershell
cd functions/tg-webhook-proxy
npm test
```

Ожидаемо: 5/5.

## Деплой (Yandex Cloud, опционально)

**Где:** локальный PowerShell + консоль YC.

1. Создать функцию `tg-webhook-proxy` (runtime `nodejs22`, entrypoint `index.handler`).
2. Задать env `TARGET_URL` и `TELEGRAM_WEBHOOK_SECRET` (значения не печатать).
3. Разрешить вызов без авторизации:
   `yc serverless function allow-unauthenticated-invoke tg-webhook-proxy`
4. Поставить webhook на URL функции:
   `https://functions.yandexcloud.net/<FUNCTION_ID>`
   с тем же `secret_token`.
5. Проверить `getWebhookInfo`: без ошибок, `pending_update_count` не растёт.

## Важно

- `TELEGRAM_WEBHOOK_SECRET` должен совпадать в трёх местах: `setWebhook`,
  env функции и env приложения.
- Токен бота здесь не нужен и не хранится.
- Это не обязательный компонент: сначала пробуйте прямой webhook на контейнер.
