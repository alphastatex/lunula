---
id: photo-credits-lunula
authority: fact
scope: projects/lunula
status: active
last_verified: 2026-12-05
---

# LUNULA — фото-кредиты

> **Набор расширен (2026-12-05):** 10 фото в `landing/img/photos/` и 4
> стикера в `landing/img/stickers/` сгенерированы владельцем в
> **Nano Banana (Gemini image generation)** по промптам проекта. Локальный
> хостинг, без CDN.

Демо-контент для портфолио. Люди на фото — синтетические демо-модели, имена
мастеров вымышлены; реальные ПД клиентов не используются (D-25). Сторонние
стоковые лицензии к текущему набору не применяются: это AI-generated
демо-контент, созданный для проекта.

| Файл | Сюжет | Обработка |
|---|---|---|
| `landing/img/photos/hero-hands.webp` | Две руки с молочно-розовым глянцевым маникюром на кремовом льне | 1000×1250, WebP q82 |
| `landing/img/photos/master-anya.webp` | Портрет Ани: тёмный пучок, кремовая рубашка, сливовый фартук, кисть | 900×1125, WebP q82 |
| `landing/img/photos/master-margo.webp` | Портрет Марго: медные волосы, сливовый маникюр, розовый шёлк | 900×1125, WebP q82 |
| `landing/img/photos/master-kira.webp` | Портрет Киры: чёрные волосы с чёлкой, сливовый топ, дизайн ногтей | 900×1125, WebP q82 |
| `landing/img/photos/about-anya.webp` | Мастер за работой в студии: кремовая рубашка, сливовый фартук, кисть | 900×1125, WebP q82 |
| `landing/img/photos/work-julia.webp` | Нежный молочно-розовый глянец, лепесток розы в фоне | 900×1125, WebP q82 |
| `landing/img/photos/work-rings.webp` | Сливовый маникюр с двумя скульптурными золотыми кольцами | 900×1125, WebP q82 |
| `landing/img/photos/work-allef.webp` | Сливовый глянец, рука с кремовой керамической чашкой | 900×1125, WebP q82 |
| `landing/img/photos/work-paint.webp` | Процесс: кисть наносит розовое покрытие на ноготь | 900×1125, WebP q82 |
| `landing/img/photos/work-pause.webp` | Пауза между визитами: рука с маникюром, чай, песочные часы | 900×1125, WebP q82 |

Обработка фото: центральный кроп 4:5, ресайз под слоты лендинга, WebP q82
(`method=6`, `optimize`), метаданные удалены. Итоговый вес — 23–78 КБ на файл;
исходные 2K-генерации в репозиторий не коммитятся.

## Стикеры

| Файл | Мордашка | Обработка |
|---|---|---|
| `landing/img/stickers/cat.webp` | Котик, любопытные глаза, лапка, сердечко | 256×256, WebP lossless + alpha |
| `landing/img/stickers/bunny.webp` | Зайчик, сложенное ухо, звёздочка | 256×256, WebP lossless + alpha |
| `landing/img/stickers/fox.webp` | Лис, подмигивание, сердечко, искра | 256×256, WebP lossless + alpha |
| `landing/img/stickers/bear.webp` | Сонный медведь, луна | 256×256, WebP lossless + alpha |

Стикеры — AI-generated демо-иллюстрации (Nano Banana, 1K, квадрат). Белый фон
удалён, альфа-канал сохранён; в дизайне используются как декоративные
`aria-hidden`-элементы (hero, bento-note, галерейная записка, booking-aside).

Промпты задают единый стиль: warm editorial beauty, cream `#F5EDE4`, dusty
rose `#D4A5A5`, deep plum `#6B4E71`, kawaii die-cut sticker, плоская
иллюстрация, без текста/логотипов/watermark.
