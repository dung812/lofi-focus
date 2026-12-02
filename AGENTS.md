# AGENTS.md — Lofi Focus

Instructions for any coding agent working in this repository. Read this file first, then `docs/AGENT_BRIEF.md`
(current state + the task for the current phase) and `docs/ARCHITECTURE.md`.

## What this is

A lightweight, local-first, responsive **PWA** (Svelte 5 + Vite + TypeScript): a lofi scene (video, day/night/rain),
music moods, a 15-sound ambient mixer, plus a pomodoro timer, a todo list and session statistics. It rewrites an old
vanilla-JS lofi app. Owner and only user for now: **Dung** (Vietnamese speaker).

## Language rules (important)

- **Everything you write for the repo is English**: code, identifiers, comments, commit messages, docs in `docs/`.
  (Some older comments are Vietnamese; leave them, write new ones in English.)
- **UI strings are never hardcoded.** Every user-visible string goes through i18n (`src/lib/i18n/vi.ts` is the source of
  truth, `en.ts` must have exactly the same keys; a test enforces this). Default language is Vietnamese.
- **Your final report to Dung must be in Vietnamese**: what you built, how to run/verify it, what you could not verify,
  open questions. Keep it short and concrete. Do not paste long diffs.

## Commands

```bash
pnpm install
pnpm dev            # dev server (host: true → open from phone/tablet on the LAN)
pnpm verify         # check + lint + format:check + test + build — must pass before you report done
pnpm test:e2e       # Playwright, 4 viewports (needs `pnpm exec playwright install chromium`, or PW_CHROME=/path/to/chrome)
pnpm assets         # re-optimise raw media from assets-src (not in git); see scripts/optimize-assets.mjs
pnpm icons          # regenerate PWA icons from public/favicon.svg
```

Node ≥ 20, pnpm 10. TypeScript is pinned to 6.x (svelte-check does not support 7 yet).

## Architecture rules

1. **`src/core/` is pure TypeScript**: no Svelte, no DOM, no `Date.now()` hidden inside (pass `now`), no UI strings.
   Functions that need wording take a `Translate` (`src/core/i18nPort.ts`) or return an i18n **key**. Every core
   module has unit tests in `tests/core/`. Port logic from the Cà Chua app here, don't re-invent it.
2. **Svelte 5 runes only** (`$state`, `$derived`, `$effect`, `$props`). Shared state lives in `*.svelte.ts` class
   instances under `src/lib/**` (see `i18n`, `data/settings`, `layout/viewport`). No stores from `svelte/store`.
3. **Content is data.** Scenes, tracks, ambiences and packs live in `src/content/*` manifests. Adding/removing an asset
   must not require touching UI code. Ambient sounds are in pack `ambience-sounds`; turning a pack off must
   remove its items from the UI (`onlyEnabled`).
4. **Layout comes from the viewport store** (`phone | tablet | desktop`, `portrait | landscape`, `sheet | floating`),
   written to `<html data-layout data-orient data-panel data-aspect>`. Style with those attributes and tokens, never
   with device names. Tablet target = HUAWEI MatePad 11.5, screen ratio **3:2** (2200×1440); phone = Samsung S24 Ultra
   (~412×891 CSS px). Exact MatePad CSS viewport is still unmeasured: use Settings → Device check on the real device.
5. **Design tokens** (`src/styles/tokens.css`) for colour, spacing, radius, durations, z-index. No magic numbers.
6. **Touch targets** ≥ 44 px (≥ 48 px on `pointer: coarse`, already in tokens as `--tap`).
7. **Audio**: the UI talks only to the `audio` facade (`src/lib/audio/audio.svelte.ts`), never to Web Audio nodes. Volume
   percent → gain goes through `core/volume.ts`; every gain change uses `setTargetAtTime`. Nothing in `lib/audio` may throw
   into the UI, use `requestAnimationFrame`, or run an interval. Media files are cached by `public/sw-media.js`, not Workbox.
8. **Dependencies**: prefer none. Anything added must justify its gzip cost. Budget: initial JS < 80 KB gzip
   (currently ~75 KB; English is a lazy chunk), Lighthouse performance ≥ 90, LCP < 2.5 s, 60 fps animation.

## Animation / performance rules

- Animate only `transform` and `opacity`. No `backdrop-filter` over video. No layout-thrashing animation.
- At most **2 decoding `<video>` elements** at once; pause the outgoing one after the crossfade; pause when the tab is hidden.
- One canvas particle layer at most (later phases). Respect `prefers-reduced-motion` and the in-app **Battery saver**
  (`--motion: 0` via tokens, video stopped, poster only).
- Never drive a countdown with `setInterval` arithmetic. Store `endAt`, recompute from `Date.now()` on tick and on
  `visibilitychange` (see `core/timerLogic.ts`, `tests/core/timer.test.ts`). A Worker timer is the Phase 3 plan.

## Data rules (for Phase 3+)

- Sync-ready from day one: string ids from `newId()`, `updatedAt`, `deletedAt` soft delete, epoch ms UTC, date keys
  `YYYY-MM-DD` in local time. Settings/mix/active timer: versioned localStorage. Tasks/tags/sessions: IndexedDB (Dexie).
- Local-first. No login. Sync (Phase 4) is a share-code + Cloudflare Pages Function + D1, last-write-wins.

## Definition of done

`pnpm verify` is green; new logic has unit tests; any UI change was checked at phone, tablet-landscape,
tablet-portrait and desktop sizes (e2e covers the basics; add cases for new behaviour); no console errors; both languages
work; docs updated (`docs/AGENT_BRIEF.md` "Current state" section); report to Dung written in Vietnamese.

## Things that need Dung (do not guess)

Anything that needs his real devices (MatePad viewport, S24 audio behaviour), accounts (GitHub, Cloudflare), or a
product decision not covered in `docs/PLAN.md`. Ask in the report, or stop and ask if it blocks you.
