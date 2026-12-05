---
id: legacy-cf-archive
authority: historical
scope: projects/lunula/docs
status: archived
last_verified: 2026-12-05
---

# Legacy Cloudflare — архив CF-транспортных правок

Эта папка нужна только как справка. Cloudflare удалён из `main` на этапе G
(2026-12-05); полный старый код доступен в теге `legacy-cloudflare` (`f84b08d`).

Что здесь:

- `../legacy-cf-transport.patch` — незакоммиченные (на момент G) правки
  транспорта CF: `README.md`, `web/js/admin/*`, `web/js/miniapp/api.js`,
  `worker/src/*`, `wrangler.toml`. Применяются к `f84b08d`:
  `git apply docs/legacy-cf-transport.patch`.
- `host-transport.test.js` — untracked-тест транспорта (Bearer/CORS/redirect),
  существовавший до G; не входил в тег.

Живые CF-ресурсы (Worker, D1, KV, Pages) **не удалялись**. Откат нового пути —
`git checkout legacy-cloudflare`. Секретов здесь нет.
