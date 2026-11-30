# Phase 5 prompt — Deployment on Cloudflare, smoke tests, a week of real use

> Paste this whole file as the first message to the coding agent (Claude Code / Claude Desktop) with the repository root as the working directory.
> Phase 5 is mostly **Dung's own steps in the Cloudflare and GitHub dashboards**, so the agent's job is to make the repository deploy-ready, write exact click-by-click instructions, and then help verify the result with Dung. The agent never has, and never asks for, Dung's passwords or tokens.

---

You are the implementing engineer for **Lofi Focus**, a lightweight local-first PWA (Svelte 5 + Vite + TypeScript). Phases 1–4 are finished (foundation; audio and mixer; pomodoro, todo, statistics, backup; presets, share links, offline pack, share-code sync, polish). You are doing **Phase 5 of 5**.

## 0. Read first, in this order

1. `AGENTS.md` — rules, commands, definition of done. They are binding.
2. `docs/AGENT_BRIEF.md` — "Current state (end of Phase 4)": what exists, what is NOT verified.
3. `docs/ARCHITECTURE.md` — **Service worker media cache**, **Presets, share links, offline pack (Phase 4A)**, **Share-code sync (Phase 4B)** (protocol, server, limits, the local `wrangler pages dev` smoke test).
4. `docs/PLAN.md` — Phase 5. `docs/MANUAL_TESTS.md` — the device checklist (items 1-24); you add the deployment smoke tests.
5. The deploy-relevant files: `functions/api/sync.ts`, `worker/handler.ts`, `worker/schema.sql`, `wrangler.toml` (the D1 database id is a **placeholder**), `vite.config.ts` (PWA; `navigateFallbackDenylist` for `/api/`), `public/sw-media.js`, `public/` (icons, manifest assets), `package.json` (`packageManager`, engines).

Run `pnpm install && pnpm verify` first and confirm it is green (Node ≥ 20; `PW_CHROME=/path/to/chrome` if Playwright browsers are not installed).

## 1. Product context

- Owner / only user: **Dung** (Vietnamese). Personal use; **free tiers only** (Cloudflare Pages, D1, GitHub). No accounts in the app, no login.
- Devices (Chrome): PC; Samsung S24 Ultra (≈ 412×891 CSS px); HUAWEI MatePad 11.5 (ratio 3:2).
- The app is already fully usable without a server. The **only** server feature is sync (`POST /api/sync`, a Pages Function with a D1 database). Static files are `dist/` (about 66 MB of media: largest file 10.4 MB, under the Pages limit of 25 MiB per file and 20 000 files). **Decision (Dung, 2026-11-29): media stays in the project, no R2.**
- Assets from lofi.co are for personal use. A public deployment is reachable by anyone who knows the address. **Done (2026-11-30):** the lofi.co _scene_ is in pack `lofi-co-scenes` (`localOnly`), and the deployed build must be made with `pnpm build:public`, which keeps it out of `dist/`; the default scene `lofi-desk` ("Work") is original artwork. **Still open:** the lofi.co music and ambient sounds (pack `lofi-co-legacy`) are not local-only yet: see section 8.

## 2. Goal of Phase 5

Dung opens one HTTPS address on the PC, the S24 and the MatePad, installs the app on each, and syncs his data between them with a share code. Everything is documented so that he can redo the setup alone.

## 3. Detailed requirements

### 5.1 Make the repository deploy-ready (agent)

- `wrangler.toml`: set a `compatibility_date` that Cloudflare supports (the local wrangler used on 2026-11-29 only knew `2025-11-09`; use a date it accepts, no later). Keep the D1 binding name `DB`; the `database_id` stays a clearly marked placeholder that Dung replaces.
- `public/_headers` (Cloudflare Pages format): `/*` security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, `Permissions-Policy` limited to what the app uses: wake-lock, vibrate), a **Content-Security-Policy** that the app really works under (inline styles from Svelte, module workers, `blob:` for media, `connect-src 'self'`; test it in the built app with the browser console open, relax only what is needed and write down why), `sw.js` and `index.html` and `manifest.webmanifest`: `Cache-Control: no-cache`; `/assets/*` media: a long `max-age` (they are not content-hashed, so choose a length you can justify; the service worker caches them anyway); hashed JS / CSS / fonts: `immutable`. Add a test or script that fails if `_headers` is missing from `dist/`.
- `public/_redirects` is **not** needed (Pages serves `index.html` for unknown paths); check that `/api/*` is never answered with the page, and that opening `/#sync=…` and `/#mix=…` works on the deployed domain.
- `docs/DEPLOY.md` (English, with a short Vietnamese summary at the top for Dung): exact click-by-click steps, each with the thing to check afterwards:
  1. Put the repository on GitHub (private is fine): `git remote add`, first push (the repository is local only today). Check `.gitignore` (no `assets-src`, no secrets).
  2. Cloudflare dashboard → Workers & Pages → Create → Pages → connect to Git; framework preset none; build command `pnpm build:public` (**not** `pnpm build`: only the public build leaves local-only packs out); output directory `dist`; environment variable `NODE_VERSION=22` (and pnpm picked up from `packageManager`).
  3. Create the D1 database `lofi-focus-sync` (dashboard or `npx wrangler d1 create`), copy its id into `wrangler.toml`, commit. Apply `worker/schema.sql` **to the remote database** (`npx wrangler d1 execute lofi-focus-sync --remote --file=worker/schema.sql`) and show how to verify the tables.
  4. Check that the D1 binding named `DB` is attached to the Pages project (Settings → Bindings; note that with a `wrangler.toml` in the repository the file is the source of truth) and redeploy.
  5. First visit; `POST /api/sync` smoke test with `curl` (create, push, pull, erase) using a throw-away code.
  6. Custom domain (optional), how to see logs, how to roll back to a previous deployment, how to delete everything.
  7. Cost and limits: what the free tier allows (requests, D1 rows, storage) against what the app does; what happens when a limit is hit (the app keeps working, sync reports an error).
- A small script `scripts/smoke-deploy.mjs <base-url>` (Node, no dependencies): checks `/`, `/manifest.webmanifest`, `/sw.js`, an icon, one media file with `Range`, the response headers from `_headers`, and the whole `/api/sync` round trip with a random code (create → push → pull → erase). Dung runs it after each deploy; it prints PASS / FAIL per check.

### 5.2 Guide Dung through the real deployment (with him)

The agent cannot do these; it walks him through them in Vietnamese, one step at a time, and reads the results he pastes back: GitHub repository, Cloudflare project, D1 database, redeploy, `smoke-deploy.mjs`, install the PWA on the three devices, then the sync checks of `docs/MANUAL_TESTS.md` items 20-24 and the offline items 16-19.

### 5.3 Fix what real devices show

Triage everything Dung reports from `docs/MANUAL_TESTS.md` (items 1-24). Fix bugs with a failing test first. **MatePad:** use the real CSS viewport from Settings → Device check (the stand-in is 1100×733) to adjust `focus` points in `src/content/scenes.ts` and the panel proportions, and update the e2e viewport in `playwright.config.ts`.

### 5.4 One week of real use

A short log template in `docs/MANUAL_TESTS.md` ("Week of use": date, device, what broke, what felt wrong, sync conflicts seen). At the end: a prioritised list of what to improve next (candidates: Kanban board, a QR code for the sync link, more scenes, own music packs with clear licences, a second scene picker).

## 4. Testing requirements

- All existing tests stay green (226 unit and 385 e2e plus the polish tests at the end of Phase 4); `pnpm verify` and `pnpm test:e2e`.
- Unit or script tests for anything new that is pure (for example parsing `_headers`).
- `scripts/smoke-deploy.mjs` runs against `pnpm preview` for the static checks, and against `wrangler pages dev` (see ARCHITECTURE) for the sync round trip; neither needs a Cloudflare account.
- Lighthouse on the **deployed** URL, mobile profile: keep performance ≥ 90, LCP < 2.5 s, initial JS < 80 KB gzip.

## 5. Constraints (recap, do not violate)

- Never ask for, store, print or commit Dung's passwords, API tokens, or the production D1 id if he considers it private; the D1 id is not a secret, tokens are. Do not enter credentials anywhere on his behalf.
- No new runtime dependency. `wrangler` is used through `npx`, not added to `package.json`, unless Dung agrees.
- Svelte 5 runes only; `src/core` stays pure; English for code, comments, docs, commit messages; small, focused commits.

## 6. Out of scope

New features, new scenes or music, accounts / login, paid Cloudflare plans, R2 (decided against; revisit only if the media library grows to hundreds of MB).

## 7. Definition of done

- `pnpm verify` and `pnpm test:e2e` green; `docs/DEPLOY.md`, `public/_headers`, `scripts/smoke-deploy.mjs` in place and tested locally.
- Dung has the app installed on the PC, S24 and MatePad, `smoke-deploy.mjs` passes against the real address, and sync works between two devices (MANUAL_TESTS 20-24).
- `docs/AGENT_BRIEF.md` "Current state (end of Phase 5)", `docs/MANUAL_TESTS.md` week-of-use log, README updated with the deployed address (if Dung wants it written down).

## 8. Things you must NOT guess — ask Dung (in Vietnamese)

- **Whether the lofi.co music and ambient sounds (pack `lofi-co-legacy`) may be public** (the lofi.co scene is already kept out by `pnpm build:public`). They are licensed for personal use only. Options: keep the deployment private (Cloudflare Access is free for a few users, or a hard-to-guess project name is _not_ enough), or disable the pack `lofi-co-legacy` for the public build and ship only the Creative Commons and own tracks. Present the options and the consequences, then let him choose; do not publish before he has answered.
- His GitHub and Cloudflare account choices, the production domain, whether the repository is public or private.
- Real-device behaviour (S24 / MatePad): installing the PWA, offline after the pack, sync on mobile data, share links from a messenger app.

## 9. Final report — write it in Vietnamese, for Dung

Short and concrete: 1. Đã làm gì. 2. Các bước Dung đã làm / còn phải làm (trỏ tới `docs/DEPLOY.md`). 3. Kết quả `smoke-deploy.mjs`. 4. Chưa kiểm tra được gì và vì sao. 5. Số liệu: số test, JS gzip, Lighthouse trên địa chỉ thật. 6. Danh sách commit. No long diffs.
