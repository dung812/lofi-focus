# Architecture

## Stack

| Concern                    | Choice                                                                                                         |
| -------------------------- | -------------------------------------------------------------------------------------------------------------- |
| UI                         | Svelte 5 (runes) — SPA, no SvelteKit                                                                           |
| Build                      | Vite 8, TypeScript 6 strict                                                                                    |
| Styling                    | Scoped CSS + CSS variable tokens (`src/styles/tokens.css`), no CSS framework                                   |
| Icons                      | `unplugin-icons` + `@iconify-json/lucide` (`import I from '~icons/lucide/timer'`), compiled to inline SVG      |
| Fonts                      | Self-hosted woff2 (Lexend variable, Be Vietnam Pro 400/600; latin + vietnamese subsets)                        |
| PWA                        | `vite-plugin-pwa` (Workbox generateSW + `public/sw-media.js`), `registerType: 'prompt'`: no reload mid-session |
| Audio                      | Web Audio API, thin hand-written layer (`src/lib/audio`), no library                                           |
| Tests                      | Vitest (unit, `tests/**`), Playwright (e2e, 4 viewport projects), svelte-check, ESLint, Prettier               |
| Data (Phase 3)             | Dexie (IndexedDB) + versioned localStorage                                                                     |
| Sync / hosting (Phase 4–5) | Cloudflare Pages + Pages Function + D1                                                                         |

## Folder map

```
src/
  main.ts, App.svelte      entry; starts viewport + pwa, mounts App
  core/                    PURE logic (no DOM/Svelte/UI strings) — ported from Cà Chua, unit-tested
    timerLogic, taskLogic, dueLogic, dates, stats, tagLogic, checklistLogic, archiveLogic,
    boardLogic, focusLogic, transferLogic, text, ids, i18nPort
    Phase 3B: statsExtra (overview, heatmap, streaks, hours), backup (format, parse, merge plan, apply, CSV)
    Phase 3: pomodoroSettings, settingsStorage (v3), timerMachine, sessionLogic, taskOps, todoView
    Task board: taskOrder (manual order keys), quickAdd (syntax parser), taskGroups (group by), workspace (layout, shortcuts)
    Phase 2: volume (percent <-> gain), rainLogic (hysteresis), trackQueue (next/prev/shuffle),
             bufferCache (LRU eviction plan), mixStorage (lofi.mix load/validate/serialize)
  content/                 manifests: scenes, tracks, ambiences, packs (+ types)
  lib/
    i18n/                  vi.ts (source of truth), en.ts, translate.ts (pure), index.svelte.ts (reactive t())
    layout/                viewport.svelte.ts (classify), Dock, PanelHost, BottomSheet, FloatingPanel, panels.svelte.ts
    scene/                 SceneStage (2-layer video crossfade), scene.svelte.ts (variant selection)
    data/                  settings.svelte.ts (localStorage, versioned), storage.ts (localStorage that never throws)
    pwa/                   pwa.svelte.ts (SW registration, update + install prompts), wakeLock.svelte.ts
    focus/                 focus.svelte.ts (timer state), timer.worker.ts + waker.ts, cues.ts, FocusPanel / TimerView / TaskPicker / FocusChip / FlipClock / PhaseOverlay
    todo/                  todo.svelte.ts (Undo toast, startFocus), quickCreate.ts, TodoPanel (today only), TaskRow, UndoToast
    workspace/             task board (lazy): state.svelte.ts, Workspace shell, ListView / WsRow, BoardView / BoardCard,
                           TaskDetail (autosave), TagManager, GuideView + guide.ts, QuickAddBar, BulkBar, MoveMenu,
                           dnd.svelte.ts (pointer drag and drop), ordering.ts, actions.ts, wt.svelte.ts + messages/{vi,en}.ts
    audio/                 engine.ts (Web Audio glue), audio.svelte.ts (reactive facade), rain.ts, mediaSession.ts, MixerPanel.svelte
    ui/                    Icon, Toggle, Segmented, Slider, SettingsPanel, DeviceCheck, StartOverlay, UpdateToast, ComingSoon, css.ts
    history/               StatsPanel (tabs), OverviewView, DetailsView, HistoryView, BarChart (lazy-loaded)
    presets/ sync/         empty — filled in Phase 4
  styles/                  fonts.css, tokens.css, base.css
  assets/fonts/            woff2 files bundled by Vite
public/assets/             scenes/, music/, ambience/, ui/ (committed; produced by `pnpm assets`)
public/sw-media.js         media caching for the service worker (imported by the generated sw.js)
public/sw-notify.js        notification click handler (same)
scripts/                   optimize-assets.mjs, gen-icons.mjs
worker/                    (Phase 4) Pages Function + D1 schema
tests/                     core/*.test.ts, content/i18n/viewport tests, e2e/*.spec.ts (+ e2e/helpers.ts)
```

## Key decisions

- **Layout by measurement.** `classify(width, height)` in `layout/viewport.svelte.ts`: phone if the short side < 600 CSS px;
  desktop if width ≥ 1200; otherwise tablet. Portrait → bottom sheet (3 snap points, drag handle); landscape → floating
  panel. Aspect bucket (`square | 3x2 | 16x9 | tall`) is exposed for scene cropping. Tested in `tests/viewport.test.ts`.
- **Scene = manifest + variant.** `variantKey` is derived from time of day and `raining`. Each scene declares video
  variants (day, night, rainDay, rainNight) with 1080p (desktop/tablet) and 720p (phone) sources plus a poster, and focal
  points (`object-position`) for landscape/portrait crops. `kind: 'svg'` is reserved for hand-drawn scenes (Café/Desk, later).
- **Crossfade.** Two stacked `<video>`s; the incoming one loads and plays, then opacity flips (`--dur-crossfade`, 1.2 s); the
  outgoing one is paused afterwards. Poster `<img>` sits underneath (instant first paint / battery saver fallback).
- **i18n.** Typed keys from `vi.ts`; `t(key, params)` replaces `{name}`; unknown key returns the key. `src/core` never
  imports i18n: it returns keys or receives a `Translate`. `tests/i18n-core.test.ts` scans core for keys and for
  hardcoded accented strings. Only `vi.ts` is in the main bundle; `en.ts` is a lazy chunk (about 7 KB gzip), loaded when the
  person picks English, or before the first paint when English was saved (`main.ts` mounts after `i18n.ready`; a plain
  promise, because a top-level await splits the main bundle into many chunks). `i18n.lang` changes only once the dictionary
  is there, so text never mixes languages (`tests/i18nLazy.test.ts`).
- **PWA caching.** Precache app shell, fonts, posters, icons (about 755 KiB). Video / music / ambience are **not**
  precached (47 MB); `public/sw-media.js` caches them on first use in `lofi-media-v2` (bumped with `MEDIA_CACHE` in `core/offlinePlan.ts`
  whenever a file is replaced under the same URL; older `lofi-media-*` caches are deleted on activate). It replaces Workbox
  `runtimeCaching` + `rangeRequests` on purpose: a media element only ever sends `Range: bytes=0-`, servers answer 206,
  Workbox stores only 200, so that cache would not fill. See "Service worker media cache" below. Phase 4 adds an
  explicit offline pack.
- **Ported Cà Chua core.** 13 modules; strings replaced by keys (`status.*`, `section.*`, `due.*`, `period.*`, `weekday.*`,
  `duration.*`, `tag.error.*`, `transfer.error.*`, `month.name.*`). `transferLogic` reads the Cà Chua export format
  (`format: 'cachua-todo'`, version 1) so Dung can import his existing tasks. The DB layer and notifications from Cà Chua were
  **not** ported (platform-bound): rebuild with Dexie, the Notification API and Web Audio.

## Assets

`pnpm assets --src <dir-with-source-assets>` produces everything under `public/assets` (not required at build time — the
output is committed so Cloudflare Pages needs no ffmpeg). 1080p videos are remuxed (no re-encode, audio stripped);
720p are encoded x264 CRF 26. Largest file ≈ 6 MB (well under Pages' 25 MiB/file limit).

## Audio (Phase 2)

Pure decisions live in `src/core` (unit-tested without Web Audio); browser glue lives in `src/lib/audio`.

```
<audio> ─ MediaElementSource ─ fadeGain ─ musicGain ──────────────┐
AudioBufferSource(loop) ─ ambGain[city-rain] ─────────────────────┤
AudioBufferSource(loop) ─ ambGain[fireplace] ─ … (one per sound) ─┴─ masterGain ─ destination
```

- **Layers.** `audio.svelte.ts` (`audio`) is the only thing the UI talks to: reactive `ready / playing / mood / trackId /
masterVolume / musicVolume / shuffle / ambienceVolume(id)` plus setters. It owns the persisted mix, the track queue and
  the rain → scene link, and drives `AudioEngine` (`engine.ts`), which owns every node. The engine is created in the
  start-overlay tap (`audio.start()`), because browsers only allow sound after a gesture; before that all setters work
  and are applied when the engine appears. Static import (≈ +8 KB gzip) so the `AudioContext` is created synchronously
  inside the gesture.
- **Volume.** UI percent 0–100 → gain `(v/100)²` (`core/volume.ts`). Every change goes through
  `setTargetAtTime` (τ = 50 ms) and never `cancelScheduledValues`, so there is no zipper noise and no jump.
- **Music.** One `<audio>` element (streams; the 2–6 MB files are never decoded into RAM) through a
  `MediaElementAudioSourceNode`. Mood / manual track change: fade out (τ = 100 ms, 400 ms wait), swap `src`, fade in.
  Natural `ended` advances without a fade. The next track (decided in advance by `core/trackQueue`, never the same twice
  in a row) is warmed by a second muted, never-played `<audio preload="auto">`. Shuffle "previous" walks real history.
- **Track metadata and loudness.** `TrackDef` has optional `title / artist / license / sourceUrl / gainDb`. A track with a
  `title` is shown under that title (never renamed), otherwise as "<mood> <index>". `gainDb` (clamped to -12…+6 dB by
  `core/clock.dbToGain`) drives a `trimGain` node before `fadeGain`, set when the source is swapped. Tracks from other
  sources live in their own pack (`cc-music`) with the licence in the manifest; Settings → "Nhạc và giấy phép" renders it.
- **Track length is optional.** `durationSec` may be omitted; `lib/audio/durations.svelte.ts` then reads it from the mp3
  metadata (hidden `<audio preload="metadata">`, 2 at a time, in memory) when the track list opens. Own tracks are added
  with `own(id, mood, { title, artist, gainDb })` in `myTracks` (see the comment in `src/content/tracks.ts`).
- **Track picker.** `audio.playTrackId(id)` (history-aware, fades like Next) behind a drop-down in `MixerPanel`.
- **Ambience.** Lazy `fetch` + `decodeAudioData` on first use, then `AudioBufferSourceNode` with `loop = true`
  (gapless: Chrome trims MP3 padding; measured head/tail silence ≤ 1 ms on all 15 files). Volume 0: gain ramps down,
  the source node stops after 600 ms, the decoded buffer is released after 30 s of silence.
- **Memory policy.** Decoded stereo 48 kHz float PCM is ≈ 8–30 MB per sound (measured: 201 MB if all 15 were decoded at
  once). `core/bufferCache.planEviction` keeps at most 6 decoded buffers, evicting least-recently-used, never an
  audible one or one that is loading. Worst case with the six largest files ≈ 104 MB; typical use (2–4 sounds) ≈ 20–40 MB.
- **Failure policy.** Nothing throws into the UI. Offline / 404 / undecodable ambience → `console.warn`, the engine
  reports it, the facade sets that slider back to 0. Autoplay block → `playing = false`. No `AudioContext` at all →
  music still plays through the element (element volume), ambience reports failure.
- **Context state.** `ready` mirrors `ctx.state === 'running'`. A suspended / interrupted context is resumed on the next
  `pointerdown` / `keydown` / `touchend` and when the tab becomes visible. Audio keeps playing in a hidden tab (the video
  stops, see SceneStage). No `requestAnimationFrame` and no interval anywhere in the audio code.
- **Rain → scene.** An ambience with `drivesRain` (City rain) feeds `RainDriver` (`rain.ts`) → pure `core/rainLogic`:
  on at ≥ 10 %, off at < 5 %, a change must be wanted for 400 ms continuously; a timer finishes a pending change when the
  slider stops. Restoring a saved mix, "Reset" and "Silence all" snap without debounce. The facade sets
  `sceneState.raining`; `SceneStage` crossfades to `rainDay` / `rainNight`.
- **Persistence.** `lofi.mix` `{ v: 1, mood, trackId?, master, music, shuffle, ambience }`, validated by
  `core/mixStorage` (unknown ids dropped, numbers clamped, corrupt / unknown version → first-run defaults =
  `scene.suggestedMix` + master 70 + music 60). Written 300 ms after the last change and on `pagehide` / hidden.
  Audio never starts on load; the first tap does.
- **Media Session** (`mediaSession.ts`): title = track label (`Chill 2`), artist = app name, artwork = PWA icons,
  handlers play / pause / previoustrack / nexttrack, `playbackState` follows `playing`.
- **Wake Lock** (`pwa/wakeLock.svelte.ts`): driven by `settings.keepAwake` (off by default); re-requested on
  `visibilitychange`; the Settings switch is disabled with a hint when the API is missing.

## Service worker media cache

`public/sw-media.js` is pulled into the generated `sw.js` with `workbox.importScripts`. It registers its `fetch` listener
before Workbox's router and stops propagation for `/assets/(scenes|music|ambience)/*.(mp4|mp3)`:

| Request                 | Cache | Result                                                                                     |
| ----------------------- | ----- | ------------------------------------------------------------------------------------------ |
| any                     | hit   | cached full file, sliced for `Range` (206, correct `Content-Range`; 416 when out of range) |
| whole file (`fetch()`)  | miss  | fetched, stored, returned (ambience path)                                                  |
| `Range` (media element) | miss  | streamed from the network at once; a full copy fills the cache once the file plays         |

The first play of a file therefore downloads it twice (stream + background copy); later plays and seeks are local. The copy
waits until the page reports that the file plays (`MEDIA_PLAYING_MESSAGE` from the video layers and the music element, see
`lib/pwa/mediaHint.ts`) or 10 s (`FILL_FALLBACK_MS`): started at once, it took half the bandwidth the first frame was waiting
for. Measured 2026-12-02 on a shared 4 Mbps link (first visit, first change of scene): before, the new scene never showed
(the 20 s load limit gave up); after, 4.7-4.9 s (2 Mbps: about 10 s). The 20 s limit now counts time without any data
(`progress` restarts it), so a slow but steady load is not abandoned.
`clientsClaim: true` makes the first visit's service worker take control immediately. Covered by
`tests/e2e/sw-media.spec.ts` (206 slices, 416, whole file, a real `<audio>` load and seek, cold and warm).

**Updates ("Có phiên bản mới" → "Tải lại").** `registerType: 'prompt'`: a new deploy installs a worker that waits; pressing
"Tải lại" (`lib/pwa/pwa.svelte.ts#applyUpdate`) sends `SKIP_WAITING` and the page reloads when the new worker takes control.
Chrome activates a skip-waiting worker only once the old one has no unfinished event, and the background fills above are kept
alive by `waitUntil` (a large video or track: seconds to minutes, reproduced 2026-12-02: the button seemed dead). So the page
first posts `MEDIA_RELEASE_MESSAGE` (`core/offlinePlan.ts`) to the running worker, which aborts every fill and starts no new one;
the takeover then happens in about a second. If the page has not reloaded after 5 s it reloads anyway. The toast uses
`--z-update`, above the start screen (`--z-overlay`) and the flip clock. Unit tests run `sw-media.js` in a fake worker scope
(`tests/core/mediaCache.test.ts`). The fix only helps once the deployed worker has it: the first update after deploying it is
still slow for a device that runs the older worker.

## Focus, Todo and storage (Phase 3A)

```
core/timerMachine (pure) ←─ focus.svelte.ts ──→ Worker wake-ups (tick 250 ms / due) · lofi.active · data store · audio.chime
                                 └─ cues.ts: vibrate · showNotification (via the SW registration)
core/taskOps + todoView (pure) ←─ data.svelte.ts (in-memory lists, write-through) ──→ db.ts (IndexedDB v1 / memory fallback)
```

- **Timer.** All transitions are pure functions of `(state, now, config)` in `core/timerMachine.ts`; `focus.svelte.ts` only
  feeds them the clock and carries out the results. The countdown is never counted: `remainingMs = endAt − now` on every wake-up,
  so a throttled background tab, a sleeping device or a reload cannot make it drift. The Worker (`timer.worker.ts`) is just a
  wake-up source (dedicated workers are not throttled like page timers); without Workers the page uses plain timers.
  `visibilitychange` re-reads the clock at once. `lofi.active` holds the phase so a reload resumes it; a phase that ended while
  the app was closed completes silently (session recorded, notice "ended N min ago", no cues, no auto-start).
- **Sessions** are written once, when a focus phase completes, against the task selected at that moment; everything shown about a
  task (count, focus time, today / total) is computed from the session list, never stored twice.
- **Data store.** `data.svelte.ts` loads all five IndexedDB stores into `$state.raw` arrays once and writes every change
  through (memory first, disk after), so the UI never waits for the disk. Tasks carry `tagIds`; delete is a tombstone;
  daily ticks are rows `taskId:date` (a daily task is done "today" when it has a done row for today's key, so it resets by
  itself); the checklist of a daily task resets the same way (`doneOn === today`). IndexedDB migrations only ever add.
- **Cues.** Chime = three sine notes through the master gain (`AudioEngine.playChime`). Notifications: Android Chrome has no
  `new Notification()`, so `ServiceWorkerRegistration.showNotification` is used, with the constructor as the desktop / dev
  fallback; `public/sw-notify.js` handles the click (focus the open window). Permission is requested only from the Settings
  switch (a user gesture).
- **Immersive mode.** `html[data-immersive]` is set while a focus phase runs and the user has been idle for 5 s; CSS fades the
  dock (opacity only). Input events re-arm a single timeout (no interval).
- **Bottom sheet.** It opens at the full snap (92 % of the viewport; a thin strip of the scene stays tappable to close).
  At the peek / half snaps the sheet's lower part is off-screen; the body leaves that part out of its box
  (`margin-bottom: var(--hidden)`) so it scrolls exactly what is visible, and `#app` is `overflow: clip` so nothing can scroll
  the page itself.

## Task board ("Bảng việc")

```text
Focus panel · To-do tab (today only) ──open──▶ workspace (state.svelte.ts) ──lazy──▶ Workspace.svelte
                                                  │ page / view, query, tagId, sort, group, selection, detail
                                                  │ saved as lofi.workspace {v:1, sort, group, page}
ListView / BoardView ── Dnd (pointer events) ──▶ ordering.applyDrop ──▶ data.moveTask (one record, Undo)
TaskDetail ── autosave (choices at once, text after 500 ms / blur) ──▶ data.putTasks; Undo = restoreSnapshot
```

- **Layout.** `core/workspace.ts` `workspaceMode(w, h)`: wide (≥ 1200 px: rail + list + detail column), medium (landscape
  ≥ 800 px: compact rail, detail slides over with a scrim), narrow (full screen, tabs, detail as its own page). The window is an
  opaque surface over a dark scrim (no blur over the video); only transform / opacity animate.
- **History.** Opening the board pushes a history entry, opening the detail on medium / narrow pushes another; `popstate`
  closes the detail first, then the board, so Android Back behaves. Closing from the UI goes back the same number of entries.
- **Manual order.** Tasks have an optional `order`; the sort key is `order ?? createdAt` (old tasks keep their place). A move
  writes only the moved record with the midpoint between its new neighbours (`core/taskOrder.reorderKeys`); when there is no
  room, or the keys are not increasing, the list is renumbered in steps of 1024. Dragging within a list while another sort is
  on first freezes the order on screen into keys and switches the sort to "manual" (toast says so). `order` travels with
  backup and sync (`transferLogic.parseTask`), last-write-wins like every field.
- **Drag and drop** (`dnd.svelte.ts`, no library): `data-drag-id` on cards / rows, `data-drop-zone` on lists / columns,
  `data-handle-only` + `data-drag-handle` for list rows (only the grip drags, so the rows scroll), `data-nodrag` on buttons.
  Mouse starts after 6 px; touch / pen after a 350 ms hold (a hold without moving opens "Chuyển sang", for people who cannot
  drag). A clone ghost and a drop line live on `<body>`; a non-passive `touchmove` stops the page from scrolling during a drag;
  near an edge the column / board auto-scrolls (requestAnimationFrame, only while dragging); Esc cancels; the click after a drop
  is swallowed. Keyboard: ↑ / ↓ on the grip (`ordering.nudge`).
- **Phone.** Cards show only ⋯ (CSS on `html[data-layout='phone']`); its menu (`MoveMenu`) carries focus, next column and
  every column, so it must stay the complete list of card actions. Tag / group / sort fold behind "Lọc" (`foldTools`).
- **Shortcuts** (`core/workspace.shortcutAction`, window keydown in the capture phase): nothing while typing or with a
  modifier; Enter / Space are left to the focused button; arrow keys are left to the grip, radios and tabs; `[data-ws-sub]`
  (menus) handle their own keys; nothing while the end-of-phase overlay shows.
- **Strings.** The board's words (`ws.*`, `guide.*`, `panel.todo.*`) are in `lib/workspace/messages/vi.ts` and `en.ts`, not in
  the app dictionary, so they stay out of the initial bundle; `wt()` looks there first, then falls back to the app `t()`.
  English loads as its own chunk. `tests/guide.test.ts` checks key parity, no overlap with the app dictionary, and that every key
  built at run time (views, groups, guide items) exists.
- **Quick add** (`core/quickAdd.parseQuickAdd`, accent-insensitive): `#tag` (`_` = space; unknown tags are created), `!cao/!vừa/
!thấp` or `!3/!2/!1`, `@homnay @mai @mot @cuoituan @tuansau @t2…@cn @+N @dd/mm[/yy]`, `*hangngay *backlog *canlam *danglam`,
  `~30 ~1h ~1h30`. Defaults come from the open list (Backlog → backlog, Today → seasonal doing…); a toast says where a task went
  when the syntax sent it elsewhere.
- **Bulk** (`core/taskOps.bulkChange`): status only for seasonal tasks, archive only when `canArchive`; every bulk action
  returns one Undo that restores the previous records with a fresh `updatedAt` (`revertTo`) so sync does not bring the old
  version back.

## Statistics, history, backup (Phase 3B)

- **Numbers** come only from the session list: `data.sessionRows` → `core/statsExtra.overview(rows, taskTags, kind, offset, now)`
  (period bars, totals, previous-period delta, by tag, top tasks, today, streak, all time). `now` is re-read when the local day
  changes. The previous period is cut to the same number of days while the current one is still running, so the % is fair.
- **Backup file** `lofi-focus` v1: `{ format, version, exportedAt, counts, settings, tasks, tags, checklist, dailyChecks,
sessions }`; tombstones are included so deletions travel. `core/backup.parseBackup` accepts it **and** the Cà Chua
  `cachua-todo` v1 file (validating tasks / tags / checklist through `transferLogic.parseExport`), drops malformed records and
  counts them. `planBackupImport(local, incoming)` = `transferLogic.planImport` for tasks / tags / items + `mergeById` for
  sessions and daily ticks; `applyBackupPlan` returns the new data (pure). The store applies it in memory first, then writes only
  the changed records. **This same merge is the intended core of Phase 4 sync.**
- **Rules:** a record is taken when unknown or strictly newer (`updatedAt`); a tie keeps the local copy (so a repeated import is a
  no-op); a local tombstone newer than a backup beats the backup unless the user ticks "restore deleted" (`reviveOverTombstones`).
- **IndexedDB and Svelte proxies:** records handed to IndexedDB must be plain objects; `$state` makes deep proxies that cannot
  be structured-cloned. Use `$state.raw` for such data (the data store also snapshots on write).
- The backup logic and the Stats / Data screens are lazy-loaded (dynamic `import()`), so none of it is in the initial bundle.

## Presets, share links, offline pack (Phase 4A)

- **Presets** are `PresetRec { id, name, mix, createdAt, updatedAt, deletedAt }` (`core/presets.ts`); `PresetMix` is the mixer
  state without a track. `normalizePresetMix(raw, catalog|null, fallback)` validates like `lofi.mix` (unknown mood / ambience ids
  dropped, numbers clamped, wrong types fall back); with `catalog = null` (backup parsing, where the catalog is not known) ids are
  kept and checked when the preset is applied. `audio.mixSnapshot()` reads the live mix, `audio.applyMix()` applies one using the
  normal ramped setters. `lib/presets/presets.svelte.ts` ties it to the data store; `sameMix` decides which preset is "active".
- **Schema v2** (`lib/data/schema.ts`): `STORES` lists each store with the version that introduced it; `onupgradeneeded` creates
  whatever is missing (`storesToCreate(existing)`), never touching older stores. The memory fallback has the same stores.
- **Share link**: `#mix=<base64url(JSON {v,d,m,a,u,s,r,b})>`. `core/presetShare.ts` encodes / decodes; decoding is total (returns
  `null`, never throws) and goes through `normalizePresetMix`. `main.ts` checks the hash once at load (`lib/presets/link.ts`) and
  only then imports the presets store, which decodes the hash, removes it with `history.replaceState` and applies the mix after
  the start tap (browsers need that gesture for audio).
- **Offline pack**: pure planning in `core/offlinePlan.ts` (`buildOfflinePlan` from manifest sources, `offlineStatus` against the
  cache keys, byte formatting); `lib/offline/offline.svelte.ts` does the work. It does **not** talk to the service worker: it
  `fetch`es each file in full from the page and `sw-media.js` caches complete 200 responses (see the table above). Cache name
  `lofi-media-v2` is shared with the playback path, so files cached by normal playback count as downloaded. Clearing it removes
  everything in that cache (it refills on use).

## Share-code sync (Phase 4B)

No accounts. A random **share code** (30 characters of Crockford base32 in 6 groups = 150 bits, `core/syncProtocol.generateSyncCode`)
is the only credential; whoever has it can read and write that space. Optional: with no code saved nothing of this is loaded.

- **Wire protocol** (`core/syncProtocol.ts`, shared by client, server and tests): `POST /api/sync`
  `{ v, mode: 'create'|'sync'|'erase', code, cursor, changes: { tasks, tags, items, checks, sessions, presets, prefs } }` →
  `{ v, cursor, more, changes }`. `create` makes a new code (409 if it exists), `sync` needs an existing one (404
  `unknown_code`, so a mistyped code can never silently start a new space), `erase` deletes it. Limits: body 1 MB, 400 records per
  request and per answer (`more: true` = ask again with the new cursor), 32 KB per record, 50 000 rows per code.
- **Server** (`functions/api/sync.ts` → `worker/handler.ts`, Cloudflare Pages Function + D1, `worker/schema.sql`, `wrangler.toml`):
  validates, checks that `Origin` is the same origin (no CORS is offered), rate-limits per code (120 / min) and per client address
  (600 / min) with a per-minute counter table, then stores each record only when its `updatedAt` is **strictly newer** than the
  stored one (ties keep the stored one) and gives every accepted write the next `seq` of that code. The answer is every row with
  `seq > cursor`; the new cursor is the head (or the last row of a page). The code is never stored, only its SHA-256. A cursor
  from the future (server data lost) restarts from 0. `functions/` and `wrangler.toml` are at the repository root because Pages
  requires that; the logic and the SQL are in `worker/`.
- **Client merge** (`core/sync.ts`): `runSync(config, deps)` collects records with `updatedAt > config.since` (every write in the app
  already stamps `updatedAt`, so no new write path), sends them in chunks, pulls everything after the cursor, validates it by
  running it through `parseBackup` (malformed records are dropped and counted), merges it with the **same**
  `planBackupImport` / `applyBackupPlan` as a backup import, and only then saves the new cursor. A failed run saves nothing and is
  simply repeated. `since` is the start of the last sync minus 5 minutes, so a record is never missed and at worst is sent twice
  (the server ignores equal stamps). The store (`lib/sync/sync.svelte.ts`) skips the apply when the plan is a no-op, otherwise
  replacing the lists would trigger the next sync forever.
- **Prefs**: the pomodoro settings and the language are one record (`prefs`). They have no `updatedAt` of their own, so
  `lib/data/prefsMeta.ts` keeps one in `localStorage` (`lofi.prefsAt`), bumped when the user changes either; 0 = never changed, such
  a device never pushes its defaults. Not synced: `lofi.mix`, `lofi.active`, battery saver, keep-awake, offline media.
- **Triggers**: at start-up (when a code is saved), 4 s after a change to the synced lists or prefs (an `$effect.root` that watches
  them), on `online`, when the tab becomes visible and the last sync is older than 30 s, and "Sync now". Failures retry after 30 s,
  1, 2, 4 ... up to 10 minutes (not for permanent ones: unknown code, bad request, quota). Status: off / idle / syncing / error /
  offline, with the reason shown in Settings, Sync devices.
- **Links**: `#sync=CODE` opens Settings, Sync devices with the code filled in; joining needs a tap (it merges data), and the hash is
  removed from the address bar at once. The code is hidden until "Show code".
- **Known limits**: two devices editing the same record at nearly the same time keep the later `updatedAt` (device clocks decide;
  no merge of fields); two tags with the same name created on two devices are merged by the importer's name rule, so their ids may
  differ between devices; anyone with the code can erase the space.
- **Tests**: `tests/core/sync.test.ts` (code, protocol, collect / chunk, hostile answers, two simulated devices incl. delete-vs-edit,
  idempotence, offline, paging of 900 records, prefs), `tests/core/syncServer.test.ts` (the real handler on real SQLite through
  `tests/helpers/d1.ts` and `node:sqlite`: LWW, cursors, paging, erase, limits, rate limits, quota), `tests/e2e/sync.spec.ts` with an
  in-memory mock server (`tests/e2e/syncMock.ts`, `page.route`): UI on the 4 viewports, two browser contexts sharing one mock,
  errors, offline then online, the `#sync=` link, disable / erase. No Cloudflare account is needed to run any of it.

**Local smoke test of the real Pages Function** (no Cloudflare account; wrangler is not a project dependency, `npx` fetches it):
`pnpm build`, then `npx wrangler@4 d1 execute lofi-focus-sync --local --file=worker/schema.sql`, then
`npx wrangler@4 pages dev dist --port 8788` and `POST http://localhost:8788/api/sync`. Done once on 2026-11-29 (unknown code, create,
duplicate create, push, pull, foreign origin 403, GET 405, erase) with the expected answers. Do not pass `--d1=DB` to `pages dev`: it
uses a different local database than `d1 execute`, and the function then fails with "no such table".

## Polish (Phase 4C)

- **Automatic day / night** (`core/dayNight.ts`, `settings.autoDayNight`, default off, not synced): day is 06:00-17:59 local, night the
  rest. `settings.startDayNight()` (called in `main.ts`) sets the scene from the clock and plans the next switch with one `setTimeout`
  to the next 06:00 / 18:00, re-checking when the tab becomes visible. Any explicit choice (dock button, preset, mix link) sets the
  time of day by hand and therefore turns automatic mode off. Saved as an additive field of `lofi.settings` (still version 3).
- **First-run hints** (`lib/ui/coach.svelte.ts`, `CoachMarks.svelte`, lazy): three cards (mixer, focus, day / night), each pointing at its
  dock button (`data-coach` attribute, outline via `.coach-target`), placed above the button in portrait and to its right in
  landscape. Shown once (`lofi.coach = 1`); Skip, Esc or opening any panel ends them; Settings can show them again. The e2e helper marks
  them as seen unless a test asks for them (`start(page, { coach: true })`), so they never cover the dock in other tests.
- **Packaging:** `__APP_VERSION__` (from `package.json`, now 0.4.0) and `__BUILD_DATE__` are injected by Vite (`define`) and shown at
  the bottom of Settings; Settings → Music and licences also lists the asset packs (`packs.ts`) with their licence text.
- Not done in 4C: MatePad crops and panel proportions (they need the real CSS viewport from Settings → Device check; the stand-in
  1100×733 stays), Kanban board, QR code for the sync link, a scene picker (there is only one scene).

## Scenes, packs and the public build (after Phase 4C)

- **Scenes are data** (`src/content/scenes.ts`): each has four variants (`day`, `night`, `rainDay`, `rainNight`; files
  `public/assets/scenes/<folder>/{day,night,rain-day,rain-night}.{1080.mp4,720.mp4,webp}` plus a thumbnail in
  `public/assets/ui/scene-thumbs/`), a `focus` crop point per orientation, an accent colour and a suggested first-run mix. The list
  order is the order in the picker; the first one is the default in every build. Since 2026-12-01 that is `chill-porch`
  ("Chill Vibes", Dung's own artwork: a country porch with a corgi, a cat and a wind bell), then `lofi-desk` ("Work", since 2026-12-02 a Christmas loft bedroom, Veo, 720p) and `desk-work`
  ("Desk Work", a photoreal study, 1080p 30 fps source); locally the classic scene follows as "Chill Vibes (cổ điển)". So the public
  build shows three scenes (all pack `core`), the local build four.
- **Choosing a scene** (dock button "Cảnh", `lib/scene/ScenePanel.svelte`, shown only when the build has more than one scene) changes
  only the picture and its effects (`sceneState.select` saves `sceneId` in `lofi.settings`). Music, ambient sounds, presets and the
  mix are shared by all scenes; a scene's `suggestedMix` is only used for the first-run mix of the default scene. A saved id that
  does not exist in this build falls back to the default scene. `SceneStage` already crossfades when the video source changes.
- **Loading feedback.** The tap is answered at once (the card is chosen), but the old video plays on until the new one has its
  first frame: on a first visit over a weak connection that can take seconds. If the video is not ready after 400 ms
  (`LOADING_HINT_DELAY_MS`, the veil's own fixed time does not count) `SceneStage` sets `sceneState.loading`: the chosen card
  shows a spinner (`aria-busy`) and `SceneLoading.svelte` shows a "Đang tải cảnh…" pill (`role="status"`, also with the panel
  closed and for rain / day-night changes). Cached switches finish before the delay and show nothing. No percentage: the first
  frame needs only the start of a file (all videos are faststart), so the downloaded share says nothing about when it appears.
- **Packs decide what ships.** `allPacks` (`content/packs.ts`) lists every pack; a pack with `localOnly: true` exists only in local
  builds. `vite build --mode public` (`pnpm build:public`) defines `__PUBLIC_BUILD__`, so `packs` / `scenes()` / `tracks()` /
  `ambiences()` no longer contain those packs, and `vite.config.ts` (`publicBuildGuard`) deletes every file they own from `dist/`
  (`content/publicBuild.ts#localOnlyAssets` lists them from the manifests) before the service worker's precache list is made, then
  fails the build if a file or a `sw.js` entry is left. `pnpm build` (local, and what e2e runs) keeps everything.
  `pnpm verify` runs both builds. Today the only local-only pack is `local-scenes` (the classic "Chill Vibes" scene).
- **Ambient sounds (2026-12-02, Dung's decision):** 15 of the 16 sounds are recordings in pack `ambience-sounds`, the
  same in every build, the public one included (files `public/assets/ambience/<id>.mp3`, see `scripts/optimize-assets.mjs`).
  The 16th, **wind chimes** (`wind-chimes`, group cozy), is
  a CC BY 4.0 recording by juskiddink (pack `cc-sounds`, credited in Settings). Ids, groups, names and Lucide icons never change,
  so a saved mix, a preset or a share link keeps working. The engine still supports sounds made by code (`core/ambienceSynth.ts`,
  source `synth:<id>`, rendered into an `AudioBuffer` the first time a sound is turned up, its own lazy chunk), but no manifest
  entry uses them now: to go back to a synthetic sound for one id, give that entry `src: synthSrc(id)` in
  `content/ambiences.ts`. The only local-only content is the classic scene (`local-scenes`). The e2e device projects run the
  local build; the `public` project (port 4174) runs the deployed build. `pnpm dev:public` runs the dev server with the public content.
- **Adding a scene**: put the four videos in a folder named `day|sang`, `night|toi`, `rain-day|sang-mua`, `rain-night|toi-mua`
  (`.mp4`) and run `node scripts/import-scene.mjs --src <folder> --id <scene-id>` (needs ffmpeg on the PATH or in `FFMPEG`). It writes
  `public/assets/scenes/<id>/` and the picker thumbnail. It never re-encodes what it does not have to: the `.720.mp4` of a 720p
  source is the original video stream copied bit for bit (only the audio track is dropped and the index moved to the front); the
  `.1080.mp4` of a 720p source is a lanczos upscale at x264 CRF 16 (SSIM 0.994 against the uncompressed upscale: visually lossless,
  but no more detail than the source); a 1080p source would be copied as is. Then add an entry to `allScenes` in the right pack and
  `scene.<x>` to `vi.ts` / `en.ts`. No UI code changes. `chill-porch` was made this way from Dung's 1280x720, 24 fps, 10 s loops
  (about 3-4 Mbit/s: 720p files 3.5-4.8 MB, 1080p files 7.3-10 MB, larger than the other scenes because nothing was squeezed).
- **Wind chimes are a recording** (Dung, 2026-12-01: the sound made by code had other sounds in it; he picked one of several
  recordings): "Chimes.wav" by juskiddink (https://freesound.org/s/86277/, **CC BY 4.0**, large chimes recorded indoors, nothing
  else), the public HQ preview (184 kbit/s MP3), cut to an **80 s seamless loop** (0.5-80.5 s, the next 3 s crossfaded into the
  start, +4 dB, soft limit at -1 dB, 192 kbit/s) as `public/assets/ambience/wind-chimes-juskiddink.mp3`, pack `cc-sounds`. Recordings
  are listed in `RECORDINGS` (`content/ambiences.ts`); an `AmbienceDef.credit` (title, artist, source, licence) is shown on the Music
  and licences page next to the credited tracks, as CC BY requires. The synthetic chimes (now without the breeze) stay as a fallback.
- **Veil between two pictures** (`core/sceneTransition.ts`, `SceneStage`): day, rain and night differ a lot (a bright sky against a
  grey one), and a plain 1.2 s crossfade showed a muddy double exposure. When the picture changes (not on the first load, not for the
  same picture in another quality), a gradient tinted like the incoming poster (its top third at the top, its bottom third at the
  bottom; read from a 16 x 9 canvas copy, cached per poster) rises over the old video (`--dur-veil-in`, 0.7 s), holds while the videos
  crossfade, then clears (`--dur-veil-out`, 1.1 s). Its peak opacity grows with the change of brightness (`veilPeak`, at most 0.5; none
  below 0.03). Opacity only; with motion off (reduced motion, Battery saver) there is no veil.
- **Video watchdog** (`core/videoWatch.ts`, `SceneStage`): the fix for "after a while the scene is frozen, sound and timer go on"
  (Dung, 2026-12-02, desktop Chrome on deskloop.pages.dev). Cause, reproduced with the DevTools protocol on a real Chrome 158
  (`Browser.crashGpuProcess`, script described in the 2026-12-02 report): when Chrome's GPU process restarts (sleep, display off,
  driver reset, monitor plugged in) a `<video>` that is decoding at that moment fails with `PIPELINE_ERROR_DECODE`; the element stays
  paused with `error.code === 3` and its last frame on screen, and `play()` cannot revive it. Hiding the tab for 6 minutes, going
  offline while hidden, or a GPU restart after the hidden video had been suspended (~15 s) did **not** freeze it. The watchdog looks
  at the shown layer on its `error` event, when the tab becomes visible, and on a 5 s `setTimeout` heartbeat only while the tab is
  visible (never while hidden or in Battery saver, never while a `show()` is in flight). An error, or no progress for 4 s (30 s while
  the file is still downloading), loads the file again into the other layer and crossfades over the frozen frame
  (`show(src, poster, true)`); an unexpected pause first gets one `play()`. Reloads that do not help are spaced 0 / 2 / 5 / 15 / 30 / 60 s. A
  pending `play()` no longer blocks a scene change (raced against the 20 s load timeout). Each reload is counted in
  `sceneState.recoveries` and shown in Settings, Device check ("Video cảnh tự chạy lại", with the reason of the last one).
  Device check is now a lazy chunk (1.4 KB gzip), which keeps the initial JS under 80 KB.
- **Video quality for large screens** (`core/videoQuality.ts`): phones play 720p; elsewhere the device pixels the video must cover
  (`max(width, height * 16 / 9) * devicePixelRatio`) decide: above 2200 a scene's optional `src2160` is played (a 4K monitor, a 1440p
  one at 150 %, the MatePad), otherwise 1080p. The offline pack downloads the same file. A 720p source stays soft on such screens
  whatever the encoder does (Dung's 4K monitor stretched it 3x): `scripts/upscale-scene.mjs` upscales the frames x3 with Real-ESRGAN
  (`realesr-animevideov3`, made for drawn pictures; an external GPU tool, not a dependency) and writes `.2160.mp4` (CRF 18, capped at
  16 Mbit/s so a 10 s loop stays under the 25 MiB per file of Pages), a real `.1080.mp4` scaled down from it, and a 1920 poster.
  `chill-porch` uses them (Dung ran it on 2026-12-01 and checked the result on his 4K monitor).
  `--clean day` first removes falling leaves (a temporal median on pixels that are normally still; moving parts are never touched)
  and re-encodes that variant's 720p. A scene uses its 2160p files with `variants(folder, true)`.
  For photographs and photoreal renders use `--model realesrgan-x4plus` (x4, every frame brought to 3840x2160); a source named
  `day.1080.mp4` needs `--suffix .1080`; `--denoise 3` smooths compression noise over time first so the AI does not sharpen it into
  shimmer; `--remake-720` also rebuilds the 720p from the upscaled frames. Frames go through the AI 30 at a time and the source frame
  rate is kept. `desk-work` is meant to be made with all four (command in the 2026-12-01 report).

## Deployment (Phase 5)

Step by step instructions for Dung: `docs/DEPLOY.md`. How the repository supports it:

- **Public build** (`pnpm build:public`): see "Scenes, packs and the public build". Besides leaving local-only files out, the build
  fails if any text file of `dist/` (page, scripts, styles, manifest, service worker) still names a local-only file or pack.
  `index.html` asks for the default scene's night picture first (`%DEFAULT_POSTER%`, filled in by a Vite plugin from the scene
  manifest, so it never names a scene that is not shipped). Local-only scene and pack definitions are not even in the public
  JavaScript (they are conditional on the build flag).
- **`public/_headers`** (copied to `dist/_headers`, applied by Cloudflare Pages to static files only): `X-Content-Type-Options`,
  `X-Robots-Tag: noindex`, `Referrer-Policy`, `Permissions-Policy` and a strict **Content-Security-Policy** (everything from the
  app's own origin; `'unsafe-inline'` for styles only because of the dark `<style>` in `index.html`; `blob:` for media and workers);
  no-cache for the app shell and service workers, a week for the media, the Pages default for the hashed scripts. Each header is set
  by exactly one rule for any path (Pages joins duplicates with ", "). `core/headersFile.ts` reads the file the way Pages does; the
  unit tests (`tests/core/deploy.test.ts`) check it, and `tests/e2e/csp.spec.ts` serves the page with those exact headers, then uses
  the whole app (mixer, scenes, focus timer in its Worker, every settings page, sync) and fails on any CSP violation.
- **`scripts/smoke-deploy.mjs <url>`** (`pnpm smoke <url>`): the post-deploy check, no dependency. Page, first-paint picture, headers
  of six sample paths against `public/_headers`, manifest and icons, service worker, a media `Range` request (200 is only a warning:
  `sw-media.js` copes), that no local-only file is served, and the `/api/sync` round trip with a throw-away code (unknown code 404,
  create, create again 409, push, pull, last-write-wins, bad requests 400, foreign Origin 403, erase). `--no-api`, `--local-build`
  for runs against `vite preview` or a local build. It was run against the real Function on `wrangler pages dev dist` (local D1,
  no account): 18 passed, 1 warning (miniflare's static server ignores `Range`; Cloudflare's does not, not yet confirmed there).
- Not decided by the code: whether Dung's own tracks (pack `personal`) may be shared (DEPLOY.md, section 0).

## Importing a scene from files on the device

For scenes that must never be on the server (the classic "Chill Vibes", personal use only) the app can import them on each device.

- **Scenes panel, "Nhập cảnh từ tệp"** (`lib/scene/ScenePanel.svelte`): the person chooses the scene's files (a multi-file picker, so it works on
  phones too, where folder pickers do not), names the scene and confirms. `core/sceneImport.ts` (pure, tested) decides which files count: the
  names every scene of the app uses (`day.webp`, `day.1080.mp4`, `day.720.mp4`, then `night`, `rain-day`, `rain-night`); a variant needs a
  picture and at least one video; wrong MIME types, one file over 80 MB or more than 250 MB in total are refused with a reason; extras are ignored.
- **Storage**: IndexedDB store `scenes` (schema v3, adds only), records `{ id, name, createdAt, files: { canonicalName: Blob } }`. Nothing is
  uploaded, synced, backed up or counted by the offline pack. `lib/scene/imported.svelte.ts` reads them at start-up, makes object URLs and gives
  the scene picker `SceneDef`s (`imported: true`, `name` instead of an i18n key); `sceneState.all` = the app's scenes + imported ones; a saved
  `sceneId` that is gone (deleted) falls back to the default scene. Delete (with confirmation) removes the files and revokes the URLs.
- **Why it is safe to ship**: the deployed server never has the files (they are chosen from the device's own disk). The strict CSP already allows
  `blob:` for images and media (tested in `tests/e2e/csp.spec.ts`). The Scenes dock button is always shown now, because import is possible even
  when the build has a single scene.
- **To use the classic scene on a device**: choose the 12 files of `public/assets/scenes/chill-vibes/` (they stay in the repository for local
  use; on a phone, copy that folder to the phone first). A scene imported this way has a centred crop (`50% 50%`).

- **File names and the help dialog.** A variant is complete with a picture and one video: `day.webp` + `day.mp4` is enough (a plain `.mp4` serves
  every screen); `.1080.mp4` / `.720.mp4` are optional per-screen qualities and win over the plain one for their own screen; `.2160.mp4` and any
  other file are ignored. A link above the picker ("Cách chuẩn bị tệp cảnh", `lib/scene/SceneImportHelp.svelte`) opens a dialog in the middle of the
  window that explains the required files, the recommended ones, the formats, the limits and gives a minimum and a complete example. The dialog is
  moved to `<body>` (a `position: fixed` element inside the animated side panel would be centred in the panel); Esc closes only it, in the capture
  phase, and the focus goes back to the link.
