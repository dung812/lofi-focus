# Phase 4 prompt — Presets, offline pack, sync, polish

> Paste this whole file as the first message to the coding agent (Claude Code / Claude Desktop) with the repository root as the working directory.
> Phase 4 has three stages: **4A** presets + share links + offline pack, **4B** sync, **4C** polish for the three devices. Each stage ends with a green `pnpm verify` + `pnpm test:e2e`, a short report to Dung (in Vietnamese) and a pause for his review, unless he said to continue.

---

You are the implementing engineer for **Lofi Focus**, a lightweight local-first PWA (Svelte 5 + Vite + TypeScript). Phases 1–3 are finished (foundation; audio, mixer, rain scene; pomodoro, todo, statistics, backup). You are doing **Phase 4 of 5**.

## 0. Read first, in this order

1. `AGENTS.md` — rules, commands, definition of done. They are binding.
2. `docs/AGENT_BRIEF.md` — "Current state (end of Phase 3)", what is NOT verified, deviations.
3. `docs/ARCHITECTURE.md` — folder map, **Audio**, **Service worker media cache**, **Focus, Todo and storage (Phase 3A)**, **Statistics, history, backup (Phase 3B)**.
4. `docs/PLAN.md` and `docs/PLAN_FULL.md` — **F7 Preset và chia sẻ, F9 PWA và offline, F10 Đồng bộ PC và điện thoại, "Mô hình dữ liệu", Phase 4, Phase 5** (Vietnamese) are the specification.
5. `docs/MANUAL_TESTS.md` — the format of the device checklist you extend.
6. The code you build on: `src/core/backup.ts` + `src/core/transferLogic.ts` (**the merge-by-id / last-write-wins logic already exists and is tested: sync must reuse it, not re-invent it**), `src/lib/data/db.ts` + `data.svelte.ts` (IndexedDB v1, tombstones, write-through store), `src/lib/data/settings.svelte.ts`, `src/lib/audio/*` (facade `audio`, mix persistence `lofi.mix`), `public/sw-media.js`, `public/sw-notify.js`, `vite.config.ts` (PWA), `src/lib/ui/DataSettings.svelte` (backup UI), `tests/e2e/helpers.ts` (seed / read IndexedDB helpers).

Run `pnpm install && pnpm verify` first and confirm it is green (Node ≥ 20; `PW_CHROME=/path/to/chrome` if Playwright browsers are not installed).

## 1. Product context

- Owner / only user: **Dung** (Vietnamese). Personal use; **free services only**; no accounts, no login; local-first: the app must be fully usable without sync or network.
- UI languages: Vietnamese (default) and English; every UI string through i18n (`vi.ts` is the source of truth, `en.ts` same keys; a test enforces it). `src/core` has no UI strings, no DOM, no hidden `Date.now()`.
- Devices (Chrome): PC; Samsung S24 Ultra (≈ 412×891 CSS px); HUAWEI MatePad 11.5 (ratio 3:2, viewport unmeasured; e2e uses 1100×733).
- Assets from lofi.co (pack `lofi-co-legacy`, personal use only) plus Creative Commons tracks (pack `cc-music`) and Dung's own (`personal`).

## 2. Goal of Phase 4

Dung can (a) save and re-apply **presets** of his sound mix and share a mix by link, (b) download the whole media set for **offline** use with a visible size and a delete button, (c) use the same data on PC, phone and tablet through a **share-code sync** that costs nothing to run, and (d) the app feels finished on the three devices. No new scenes or art, no accounts.

## 3. Detailed requirements

### Stage 4A — presets, share links, offline pack

**4A.1 Presets (F7).** A preset = a name + the current mix: scene variant (time of day), mood, selected track (optional), master / music volume, shuffle / repeat, per-ambience volumes (reuse `core/mixStorage` shapes and validation; add a pure `core/presets.ts` with tests). Stored in IndexedDB (new store `presets`, **schema v2 via `onupgradeneeded`: add only, never rewrite**; sync-ready fields `id`, `updatedAt`, `deletedAt`). UI: in the mixer panel, a "Presets" section: save current mix (name), tap to apply (sliders and the scene crossfade move smoothly, no hard cut), rename, delete with Undo (same 5 s toast). Applying a preset goes through the `audio` facade only.
**Share link:** `#mix=<base64url of the compact mix JSON>`; opening it applies the mix (after the start tap, as audio needs a gesture), validates like `lofi.mix` (unknown ids dropped, numbers clamped, garbage ignored without errors), contains no assets and no personal data. A "Copy link" button (Clipboard API, with a visible fallback).

**4A.2 Offline pack (F9).** Settings → "Offline": a button "Download all media" that fetches every music, ambience and scene video file the manifests list (only enabled packs) into the existing `lofi-media-v1` cache through the service worker's rules, with a progress bar, total size shown **before** starting (`HEAD` / known sizes), pause-safe (resumable: skips cached files), failure-tolerant (one failed file does not stop the rest; report it), and a "Delete downloaded media" button. Show "N of M files cached" at all times. Prefer a small message channel to `sw-media.js` (or `fetch` from the page: the SW already caches full 200 responses) over any new dependency. Make sure the 4 scene videos (not precached today) are included. Update the `DeviceCheck` page with storage usage / quota (`navigator.storage.estimate()`).

### Stage 4B — sync (F10)

**Design is fixed by the plan; do not redesign:** share code (random, ≥ 128 bits, shown as grouped text, no account), a **Cloudflare Pages Function** `POST /sync` + **D1** (free tier), last-write-wins per record by `updatedAt`, tombstones, no server-side business logic beyond storing records and returning those newer than a cursor.

- `worker/` (Pages Function + `schema.sql` + `wrangler.toml`): `POST /api/sync { code, cursor, changes: Record<store, rec[]> } → { cursor, changes }`. Tables keyed `(code_hash, store, id)`; store only a **hash** of the code; reject oversize bodies; CORS locked to the app origin; rate-limit by code hash. Write the SQL migration and a local test with `wrangler pages dev` / Miniflare if it needs no account.
- Client (`src/lib/sync/`): change tracking by `updatedAt > lastSyncedAt` per store (no new write paths: **every** data write already stamps `updatedAt`), `sync-client.svelte.ts` (state: off / idle / syncing / error / offline, last sync time), merge with the **existing** `planBackupImport` + `applyBackupPlan` (pure, tested) so sync and file import share one code path; Settings → Sync: enable (create code / enter code), sync now, last sync, disable, never required. Sync triggers: on start, after changes (debounced), on `online`, on visibility. Synced stores: tasks, tags, items, checks, sessions, presets, and the pomodoro settings + language as one record. Not synced: `lofi.mix`, `lofi.active`.
- Unit tests for the pure parts (cursor / changeset building, merge scenarios across 2 simulated devices incl. delete-vs-edit conflicts and tombstones, idempotence). An e2e with a **mock server** (`page.route`) for the happy path, offline, and error handling. Do **not** require a real Cloudflare account to run any test.

### Stage 4C — polish and packaging

- MatePad 3:2: scene crops (`focus` points in `src/content/scenes.ts`) and panel proportions in both orientations once Dung sends the real CSS viewport (Settings → Device check). Until then keep the stand-in and say so.
- S24: check audio background behaviour notes from `docs/MANUAL_TESTS.md` results Dung sends; fix what he reports.
- Kanban board for seasonal tasks (desktop only) **if still wanted** (it was cut in Phase 3A; ask Dung).
- Coach marks (first run, 3 short hints: mixer, focus, day / night; dismissible, shown once).
- Auto day / night from the device clock (setting, default off), scene picker only if a second scene exists.
- Packaging: production build smoke test, `README` run instructions, version shown in Settings, asset pack list in Credits.

## 4. Testing requirements

- **Unit (Vitest)** for every new pure module: presets (validate / serialize / share link round trip, hostile input), offline plan (file list from manifests, skip cached), sync changeset / cursor / two-device merge, schema migration v1 → v2 with sample data.
- **E2E (Playwright, 4 viewport projects)**: save / apply / rename / delete preset (+ Undo) and the share link; offline download with a stubbed cache (progress, resume, delete, failure of one file); sync with a mock server (first sync, a second "device" via a second context sharing the mock, conflict, offline then online, error banner); language switch; no console errors; no horizontal overflow; touch targets ≥ 48 px on coarse pointers; the bottom sheet scrolls what is visible.
- Keep all existing tests green (159 unit, 297 e2e at the end of Phase 3). Re-run Lighthouse on `pnpm preview` (Phase 3: 100 / 100 / 100 / 91) and keep initial JS < 80 KB gzip (now ≈ 65.6 KB): lazy-load sync, presets UI and the offline manager.

## 5. Constraints (recap, do not violate)

- Svelte 5 runes only; shared state in `*.svelte.ts` classes; **`$state.raw` for anything that goes straight to IndexedDB or `postMessage`** (Svelte proxies cannot be cloned; a Phase 3B bug).
- `src/core` stays pure. Animate only `transform` / `opacity`; no `backdrop-filter` over video; at most 2 decoding videos; respect Battery saver and `prefers-reduced-motion`.
- Touch targets ≥ 44 px (≥ 48 px coarse). Layout via `<html data-layout data-orient data-panel>` and tokens.
- No new runtime dependency unless justified with its gzip cost (none is expected). Server code has its own `package.json` under `worker/` if it needs one.
- English for code, comments, docs, commit messages. Small, focused commits.

## 6. Out of scope

Phase 5 (deployment itself: Cloudflare Pages project, domain, `_headers`, `docs/DEPLOY.md`), accounts / login, new scenes or music, payments.

## 7. Definition of done

- `pnpm verify` and `pnpm test:e2e` green per stage; Lighthouse re-measured.
- Both languages complete; no console errors.
- `docs/AGENT_BRIEF.md` ("Current state (end of Phase 4)" and a "Phase 5 task" section), `docs/ARCHITECTURE.md` (presets, offline pack, sync protocol and schema), `docs/MANUAL_TESTS.md` (≤ 12 new items: two-device sync on PC + phone + tablet, offline use after the pack download, share link on the phone).
- Create `docs/prompts/PHASE_5.md` (deployment: Cloudflare Pages + D1 setup steps Dung performs, `_headers`, `docs/DEPLOY.md`, smoke tests on the three devices, one week of real use) in the same format as this file.

## 8. Things you must NOT guess — ask Dung (in Vietnamese) or list in the report

- **Anything needing his accounts:** creating the Cloudflare Pages project and the D1 database, the production domain, the secrets. Write exact click-by-click steps; do not assume credentials. A local mock must be enough to finish and test Phase 4.
- Real-device behaviour (S24 / MatePad): offline after the pack download, sync on mobile data, share-link opening from a messenger app.
- Whether to build the Kanban board, and the default behaviour of presets (apply track too, or only volumes).

## 9. Final report — write it in Vietnamese, for Dung

Per stage, short and concrete: 1. Đã làm gì. 2. Cách kiểm tra trên PC / S24 / MatePad (lệnh + thao tác; trỏ tới `docs/MANUAL_TESTS.md`). 3. Chưa kiểm tra được gì và vì sao. 4. Việc cần Dung làm (tài khoản Cloudflare, thử trên máy thật, quyết định). 5. Số liệu: số test, JS gzip, Lighthouse trước–sau, dung lượng gói offline. 6. Danh sách commit. No long diffs.
