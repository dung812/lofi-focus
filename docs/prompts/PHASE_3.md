# Phase 3 prompt — Pomodoro, todo, stats

> Paste this whole file as the first message to the coding agent (Claude Code / Claude Desktop) with the repository root as the working directory.
> Phase 3 is big: deliver it in **two stages** (3A, then 3B). Each stage ends with a green `pnpm verify` + `pnpm test:e2e`, a short report to Dung (in Vietnamese) and a pause for his review before 3B starts, unless he said to continue.

---

You are the implementing engineer for **Lofi Focus**, a lightweight local-first PWA (Svelte 5 + Vite + TypeScript). Phases 1 (foundation) and 2 (audio engine, mixer, rain-driven scene) are finished. You are doing **Phase 3 of 5**: the Focus (pomodoro) panel, the Todo list, and Statistics, built on the pure logic already ported from Dung's "Cà Chua" app in `src/core`.

## 0. Read first, in this order

1. `AGENTS.md` — rules, commands, definition of done. They are binding.
2. `docs/AGENT_BRIEF.md` — "Current state (end of Phase 2)" and what is NOT verified.
3. `docs/ARCHITECTURE.md` — folder map, key decisions, **"Audio (Phase 2)"** and **"Service worker media cache"**.
4. `docs/PLAN.md` — the 5 phases; `docs/PLAN_FULL.md` — the long plan (Vietnamese): **F4 Focus, F5 Todo, F6 Stats, F8 Settings, "Mô hình dữ liệu"** are the specification for this phase.
5. `docs/MANUAL_TESTS.md` — the format of the device checklist you will extend.
6. Skim the code you will build on: `src/core/*` (all 13 modules + `tests/core/*`), `src/lib/audio/*` (facade `audio`, `AudioEngine`, `MixerPanel`), `src/lib/layout/*` (Dock, PanelHost, BottomSheet, FloatingPanel, panels store), `src/lib/data/settings.svelte.ts`, `src/lib/data/storage.ts`, `src/lib/ui/*` (Slider, Toggle, Segmented), `src/lib/pwa/*`, `tests/e2e/helpers.ts`, `tests/e2e/mixer.spec.ts` (how e2e stubs audio / Wake Lock).

Run `pnpm install && pnpm verify` first and confirm it is green before you change anything (Node ≥ 20; `PW_CHROME=/path/to/chrome` if Playwright browsers are not installed).

## 1. Product context

- Owner / only user: **Dung** (Vietnamese). Personal use first; free services only; no accounts; local-first.
- UI languages: Vietnamese (default) and English. **All UI text through i18n keys** (`vi.ts` is the source of truth, `en.ts` must match; a test enforces it). `src/core` never contains UI strings (return keys or take a `Translate`).
- Devices (all Chrome): PC; Samsung S24 Ultra (phone, ≈ 412×891 CSS px); HUAWEI MatePad 11.5 (tablet, ratio 3:2; CSS viewport unmeasured, tests use 1100×733).
- Already in place: scene + audio + mixer; the dock has Focus and Stats buttons that open placeholder panels (`ComingSoon`) in the existing `BottomSheet` (portrait) / `FloatingPanel` (landscape). **Todo has no dock button yet**: decide where it lives (recommended: a tab inside the Focus panel, "Việc cần làm", so the dock stays at 4+2 buttons) and say why in the report.
- Cà Chua logic in `src/core`: `timerLogic` (phase / state machine, `endAt` based), `taskLogic`, `dueLogic`, `dates`, `stats`, `tagLogic`, `checklistLogic`, `archiveLogic`, `boardLogic`, `focusLogic`, `transferLogic` (reads the Cà Chua export `format: 'cachua-todo'`, version 1), `text` (accent-insensitive search), `ids` (`newId()`), `i18nPort`. **Reuse and extend; do not re-invent.** The Cà Chua DB layer, notifications and sound were not ported: you rebuild them for the web.

## 2. Goal of Phase 3

Dung can run focus sessions (25 / 5 / 15 min, configurable) tied to optional tasks, manage a todo list (daily and seasonal tasks, tags, checklist, due dates, archive), and see statistics of the completed focus sessions. Everything persists across reloads and works on the three devices. No sync, presets, offline pack or new art in this phase.

## 3. Detailed requirements

### Stage 3A — Focus timer + Todo + storage

**3A.1 Storage (`src/lib/data/`).**

- Tasks / tags / taskTags / checklist / dailyChecks / sessions in **IndexedDB**, schema v1, with the sync-ready fields from `AGENTS.md` and `PLAN_FULL.md` → "Mô hình dữ liệu": string ids from `newId()`, `updatedAt`, `deletedAt` soft delete, epoch ms UTC, local-time date keys `YYYY-MM-DD`. Dexie is the plan; it must be **lazy-loaded** (dynamic `import()` when a panel that needs data opens, or on the first session write) so initial JS stays < 80 KB gzip (now ≈ 43 KB). If Dexie's gzip cost is not justified, a ≤ 150-line typed IndexedDB wrapper is acceptable: state the numbers in the report.
- Settings (v3): add the `pomodoro` group `{ focusMin, shortMin, longMin, longEvery, autoStart, keepAwake, chime, vibration, overlay, notify, autoArchiveDays }` with the ranges in F4 (focus 1–180, short 1–60, long 1–90, long every 2–10). Bump `lofi.settings` safely (older data must still load: see `parseSettings` + its e2e test). Reuse `settings.keepAwake` (Phase 2) for the Wake Lock; do not add a second one.
- `lofi.active` (versioned localStorage): the running timer `{ v, phase, status, durationMs, remainingMs, endAt, startedAt, cycle, taskId }`, validated with `core/timerLogic.parseStoredState`; corrupt → idle.
- Call `navigator.storage.persist()` once (after the first session is saved).
- Pure migration helpers + tests with old sample data. Unit tests for every pure helper (no IndexedDB in unit tests: put a tiny repository interface in front and fake it).

**3A.2 Timer (`src/lib/focus/`).**

- `focus.svelte.ts` (reactive class, same style as `audio` / `settings`) connects `core/timerLogic` to storage, the Worker, notifications and the audio facade. **Never** drive a countdown with `setInterval` arithmetic: store `endAt`, recompute remaining from `Date.now()` on every tick and on `visibilitychange`.
- A **Web Worker** (`timer.worker.ts`) owns the wake-up timers (tick ≈ 250 ms while visible; a single "phase ends at `endAt`" timeout while hidden) because tab timers are throttled in the background. It only posts messages; all state transitions run on the main thread through the pure functions. Fall back gracefully when Workers are unavailable.
- Phases focus / short / long; states idle / running / paused; long break after `longEvery` focus sessions; skip and reset never record a session; **only a completed focus phase records a session** `{ id, taskId|null, startedAt, endedAt, durationSec }`, immutable afterwards.
- Reopen / reload mid-phase restores the exact remaining time. If the phase ended while the app was closed: complete it silently (record the session) and show "Phiên đã kết thúc X phút trước" (i18n with params).
- Auto-start the next phase (option), auto-play music when a focus phase starts (option, default on when music is paused: call `audio.play()`; the user gesture requirement is satisfied by the Start button).
- End-of-phase cues: chime (Web Audio; add a small `playChime()` to `AudioEngine`, reuse its context, respect master volume), `Notification` (permission requested from a user gesture only; **on Android Chrome use `ServiceWorkerRegistration.showNotification`, `new Notification()` throws there**), vibration (`navigator.vibrate`, guarded), optional phase-change overlay. Each cue has a setting. No cue may throw.
- UI: Focus panel (phase tabs, big time, start / pause / skip / reset, current task picker: only unfinished tasks, "today" first, accent-insensitive search, can be empty, changeable mid-session: the session is recorded against the task selected at completion), a **clock chip** (top centre) while a phase runs, auto "immersive" (UI fades after 5 s of no input, any pointer / key brings it back; respects `prefers-reduced-motion` and Battery saver), and a fullscreen **flip clock** (large digits over the scene, enter / exit with the Fullscreen API). Keep Wake Lock on while a phase runs if `keepAwake`.
- Pomodoro settings section in Settings.

**3A.3 Todo (`src/lib/todo/`).**

- Daily tasks (weekday bitmask; done state per day via `dailyChecks`, so they reset by themselves) and seasonal tasks (backlog / todo / doing / done), priority 0–2, due date with the "Hôm nay / Ngày mai / Quá hạn N ngày" labels, estimate minutes, tags (case- and accent-insensitive names, 10 colours), sub-checklist (daily tasks: the checklist resets per day), quick add (type + Enter), "Today" view with progress x/y, filters (daily / seasonal / backlog), accent-insensitive search, tag filter, sort by priority or due, a "start focus" button on each row (selects the task and opens Focus), archive done tasks (manual; auto after N days if enabled) + archive view with "reuse" (copy), **soft delete with a 5 s "Hoàn tác" toast**. Per-task progress (sessions count and total focus time, today and overall) is computed from sessions by `taskId`, never stored.
- Kanban board (4 columns) on desktop only, **last, and cuttable if time is short** (move between columns with buttons/menu first; drag & drop only if time remains). Phone / tablet use the status chips.
- Use the existing `core` modules (`buildSections`, `sortTasks`, `todayProgress`, `focusCandidates`, `liveTask`, `tagLogic`, `checklistLogic`, `archiveLogic`, `boardLogic`, `dueLogic`). Extend them (with tests) rather than duplicating logic in components.

### Stage 3B — Stats + history + import / export

**3B.1 Stats panel.** Ported `core/stats` (periods, bars, streak, byTag, topTasks): three tiles (Today, Streak, Total); Week | Month switch with previous / next arrows; big card with the period total, % vs the previous equal-length period (correct across month and year boundaries), light SVG bar chart (no chart library); "By tag" (a task with several tags counts fully for each; plus "untagged / no task") and "Most focused tasks" (deleted and archived tasks still show by name). Optional "Details" tab (cut if slow): 12-week heatmap, hour-of-day distribution, longest streak, average per active day, all computed from sessions.

**3B.2 History.** Sessions grouped by day, newest first (time, duration, task); delete a mis-recorded session (soft delete, with undo).

**3B.3 Backup.** Export / import JSON (`format: "lofi-focus"`, version, `exportedAt`, all synced data incl. sessions, daily checks, settings subset; import merges by id, running migrations for older files; importing twice must not duplicate), export CSV of sessions, and an **importer for Cà Chua exports** (`cachua-todo` v1 via `core/transferLogic`: `parseExport` + `planImport`; show the summary before applying; errors map to the existing `transfer.error.*` keys). "Delete all history" needs a confirmation step.

## 4. Testing requirements

- **Unit (Vitest)** for all new pure logic, in `tests/core/`: every timer transition in the F4 diagram (start, pause, resume, skip, reset, complete, auto-start, long break after N, silent completion after reopen past `endAt`, stored-state validation), session recording rules, daily reset with a fake clock, stats on sample data (periods across month / year boundaries, streak window, previous-period delta), 10 000-session stats under 100 ms, export / import round trip and idempotent re-import, Cà Chua import plan, settings migration. Fake time: pass `now`, never call `Date.now()` inside `src/core`.
- **E2E (Playwright, the 4 existing viewport projects)**: open Focus, start a **short** phase (configure 1 minute in a seeded `lofi.settings`; use Playwright's clock API `page.clock` to fast-forward, do not sleep), see the chip, pause / resume, complete → a session appears in History / Stats; reload mid-phase restores the time; add / edit / complete / archive / delete + undo a task; daily task resets on the next (faked) day; the task picker; stats numbers for seeded IndexedDB data; export → clear → import round trip; Cà Chua file import; language switch updates all new labels; no console errors; no horizontal overflow; touch targets ≥ 48 px on coarse pointers; bottom sheet does not move when scrolling lists. Stub Notification / vibrate / Wake Lock / Audio as in `tests/e2e/helpers.ts`.
- Keep all existing tests green (95 unit, 112 e2e at the end of Phase 2). `pnpm verify` and `pnpm test:e2e` must pass at the end of each stage.
- Re-run Lighthouse on `pnpm preview` (Phase 2: 100 / 100 / 100 / 91, LCP 1.1 s, JS 42.8 KB gzip) and do not regress below Performance 90 or the 80 KB initial JS budget. Lazy-load heavy panels (Stats chart, Dexie).

## 5. Constraints (recap, do not violate)

- Svelte 5 runes only; shared state in `*.svelte.ts` classes. `src/core` stays pure (no DOM, no Svelte, no UI strings, no hidden `Date.now()`); `tests/i18n-core.test.ts` fails on hardcoded accented strings there.
- Animate only `transform` / `opacity`; no `backdrop-filter` over video; at most 2 decoding videos; respect Battery saver and `prefers-reduced-motion` (the flip clock must work with motion off).
- Touch targets ≥ 44 px (≥ 48 px coarse). Layout via `<html data-layout data-orient data-panel>` and tokens, never device names. Design tokens for colour / spacing / durations; no magic numbers.
- No new runtime dependency unless justified in the report with its gzip cost (only Dexie is anticipated, lazy-loaded).
- Write code, comments, identifiers and commit messages in English. Small, focused commits (e.g. "data: IndexedDB schema", "focus: timer worker", "todo: today view", "stats: period card"); do not rewrite Phase 1–2 modules beyond what is necessary and say why in the report.

## 6. Out of scope

Sync / share code / Cloudflare (Phase 4), presets and share links (Phase 4), the explicit offline media pack (Phase 4), deployment (Phase 5), new scenes or art, coach marks. The audio mixer and scene stay as they are apart from `playChime()`.

## 7. Definition of done

- `pnpm verify` and `pnpm test:e2e` green for each stage; Lighthouse re-measured and recorded.
- Both languages complete; no console errors; focus timer drift < 1 s after 25 min in a background tab (verify with the Worker + `endAt` design and a clock-faked test; real-device check goes to the manual list).
- `docs/AGENT_BRIEF.md` updated: "Current state (end of Phase 3)" and a "Phase 4 task" section (sync, presets, offline pack, polish as in `docs/PLAN.md`), listing anything unverified.
- `docs/ARCHITECTURE.md` updated: data model, storage layers, timer / Worker design, notification strategy.
- `docs/MANUAL_TESTS.md` extended (≤ 12 new items for Focus / Todo / Stats on the three devices: background timer accuracy, notification + chime with the screen locked, flip clock on the MatePad 3:2, import of Dung's real Cà Chua export).
- Create `docs/prompts/PHASE_4.md` in the same format as this file, based on `docs/PLAN.md` and `PLAN_FULL.md` (F7 presets, F9 offline pack, F10 sync).

## 8. Things you must NOT guess — ask Dung (in Vietnamese) or list in the report

- Real-device behaviour: notifications and chime with the screen off or the tab in the background on S24 / MatePad Chrome, flip-clock proportions on the 3:2 tablet, timer drift on a real phone. You cannot test these; write the checklist.
- Product decisions not in `docs/PLAN_FULL.md` (where Todo lives in the UI, default chime sound, copy of the overlay text): choose a sensible default, flag it as tunable.
- Dung's real Cà Chua export file (needed to prove the import): ask him for one; until then use a synthetic file built from `core/transferLogic` types and say so.

## 9. Final report — write it in Vietnamese, for Dung

Keep it short and concrete, per stage:

1. Đã làm gì (3–6 gạch đầu dòng).
2. Cách kiểm tra trên PC / S24 Ultra / MatePad (lệnh + thao tác cụ thể; trỏ tới `docs/MANUAL_TESTS.md`).
3. Chưa kiểm tra được gì và vì sao.
4. Việc cần Dung làm (thử trên máy thật, đưa file export Cà Chua, quyết định cần chốt).
5. Số liệu: số unit / e2e test, JS gzip, điểm Lighthouse trước–sau, thời gian tính thống kê với 10.000 phiên.
6. Danh sách commit.

Do not paste long diffs into the report.
