# Agent brief

Read `AGENTS.md` first (rules, commands, definition of done). This file is the hand-off: what exists, what is verified, what
to build next. **Update the "Current state" section at the end of every phase.**

The full, ready-to-paste prompt for each phase is in `docs/prompts/` (`PHASE_2.md` is done; `PHASE_3.md` is next). The agent
writes the next phase's prompt at the end of its phase.

## Current state (Phase 5 prepared: the repository is deploy-ready, Dung runs the Cloudflare steps)

**2026-12-02: task board, phone follow-up** (Dung agreed to both proposals). On a phone (`html[data-layout=phone]`) a Kanban card
shows only ⋯ in its top corner; the ⋯ / long-press menu ("Thao tác") now holds "Tập trung với việc này", "Chuyển sang {next column}"
and every column, so no action is lost (focus and next column take 2 taps instead of 1). The tag / group / sort boxes fold behind
a "Lọc" button (badge = active filters; the open state is local to the board), so the list starts about 100 px higher. Tablet and
desktop are unchanged. Guide texts updated; e2e cover both phone paths.

**2026-12-02: task board ("Bảng việc")** (Dung: task management like the Cà Chua app, but the 380 px Focus panel is too small).
The Focus panel's To-do tab now keeps only the quick work (open board button with the task count, quick add, today's progress
and list, tick, ▶ focus, a link to the guide); tapping a task opens it on the board. The board is a large window
(`lib/workspace/`, lazy chunk) opened from that button or the ⤢ next to the Focus tabs. Three layouts from the viewport
(`core/workspace.ts` `workspaceMode`): **wide** ≥ 1200 px = rail (views with counts, tags, Tag page) + list + detail column;
**medium** = landscape ≥ 800 px (MatePad landscape) = compact rail + detail slide-over; **narrow** (phone, tablet portrait) = full
screen with tabs, the detail is its own page. Android Back closes the detail, then the board (history entries).
Features (all six extras Dung asked for): Today / Daily / Seasonal / Backlog / **Kanban** / Archive; manual order (`order` field,
`core/taskOrder.ts`) — dragging within a list or column switches the sort to "Thứ tự của tôi"; drag and drop on Pointer Events
(no library; mouse after 6 px, touch / pen after a 350 ms hold, a hold without moving opens "Chuyển sang"); keyboard reorder
on the grip (↑ / ↓); detail **autosaves** with "Hoàn tác thay đổi" (back to how it was when opened); **group by** tag / due /
priority (`core/taskGroups.ts`); **quick-add syntax** `#tag !cao @mai ~30 *backlog` with live chips (`core/quickAdd.ts`);
**keyboard shortcuts** on desktop (n, /, 1–6, j/k, Space, Enter/e, f, x, Delete, ?, Esc); **multi-select** bulk bar (done, move,
priority, tag, archive, delete, all with Undo); **▶ focus** from any row / card (starts a focus phase if idle, closes the board);
**tag manager** (create, rename, 10 colours, delete with Undo, "show tasks"); **guide** "Hướng dẫn" (10 sections: the three kinds
of task, the seasonal life cycle, tags / priority / due / grouping, Kanban, syntax, focus, bulk, shortcuts, tips).
Board strings live in their own dictionaries (`lib/workspace/messages/vi.ts`, `en.ts` lazy) so the initial bundle stays under
budget: initial JS **78.8 KB gzip** (was 75.0). `TaskForm.svelte` is gone (the detail replaces it). Tests: 362 unit (31 new in
`tests/core/workspace.test.ts`, dictionary / guide checks in `tests/guide.test.ts`), e2e `todo.spec.ts` rewritten for the panel,
new `workspace.spec.ts` (open / close / Back, autosave + undo, quick add, search / filter / sort / group, Kanban next / move menu /
focus, mouse drag across and within columns, keyboard reorder, shortcuts, bulk, tags, archive / reuse, guide, English, touch
targets + overflow on every page); full `pnpm test:e2e` green. Fixed on the way: the board's arrow-key shortcut swallowed the
grip's ↑ / ↓ on desktop. **Not verified:** touch drag (hold then drag) on the real S24 / MatePad, Android Back from the real
browser, HarmonyOS browser. Details in `docs/ARCHITECTURE.md` ("Task board").

**2026-12-02: a slow scene change now says so** (Dung: on weak machines, the first change of scene looks ignored for a while).
Measured with 4x CPU and 5 Mbps throttling: the main thread stays responsive (frames ≤ 18 ms), the wait is the new video's first
frame. Now, after 400 ms without it, the chosen card shows a spinner and a "Đang tải cảnh…" pill appears; nothing shows for cached
switches. See `docs/ARCHITECTURE.md` ("Loading feedback"). Then (Dung: "làm cả 2"):
**the first change of scene is really faster**: the service worker's background copy of a cold file waits until the page reports
that it plays (or 10 s) instead of competing with the stream (shared 4 Mbps link: from "never" to about 4.8 s), and a video load
gives up only after 20 s without data, not 20 s in total. **Budget back under 80 KB**: English is a lazy chunk, initial JS
80.5 → 75.0 KB gzip. Details in `docs/ARCHITECTURE.md` (i18n, media caching).

**2026-12-02: "Tải lại" on the update toast now works** (Dung: pressing it did nothing on deskloop.pages.dev). Reproduced in real
Chrome: after the press the new service worker stayed `installed` for 14 s (nothing playing) or more than 15 s (music and sounds
playing), because `public/sw-media.js` keeps the old worker busy with background media downloads (`waitUntil`). Now the page asks
the old worker to abort them first (`MEDIA_RELEASE_MESSAGE`), so the reload happens within about 1 s; a 5 s fallback reloads anyway;
the button shows "Đang tải lại…"; the toast is above the "Chạm để bắt đầu" screen, which used to swallow the click (`--z-update`).
Details in `docs/ARCHITECTURE.md` ("Updates"). The first update after deploying this is still slow on devices running the old worker.

**2026-12-02: the scene video no longer stays frozen** (Dung, desktop Chrome on deskloop.pages.dev: "after a while the video stands
still, pomodoro and sound go on", often when coming back to the app). Cause reproduced on a real Chrome 158 over the DevTools protocol:
a GPU process restart leaves the decoding `<video>` with a permanent decode error (`error.code` 3) and its last frame; nothing in the app
ever reloaded it. Long hidden periods (6 min), offline, and a GPU restart while the hidden video was suspended did not freeze it. Fix:
watchdog `core/videoWatch.ts` (pure, 11 unit tests) + `SceneStage` (error event, tab visible again, 5 s heartbeat while visible:
reload into the other layer and crossfade, backoff), checked again on the real Chrome: three GPU restarts (visible, twice in a row,
3 s after hiding) all recovered. Counter in Settings, Device check ("Video cảnh tự chạy lại"). E2E `scene-watchdog.spec.ts`. Device
check became a lazy chunk: initial JS 79.8 KB gzip public (80.0 before this change; the local build is 80.1, it was 80.3).
**Not verified:** Dung's own machine over a real work session (`docs/MANUAL_TESTS.md` 42-43).

**2026-12-02: bottom sheet opens at full height** (Dung, from the S24 on deskloop.pages.dev: the Focus panel opened at half
height and needed a lot of scrolling). `BottomSheet` now opens at the full snap (92 % of the viewport, a thin strip of the
scene stays visible and closes it on tap); the handle still drags down to half / peek. E2E in `shell.spec.ts`.

**2026-12-02: scenes are named after the place, per language** (Dung chose): `chill-porch` Hiên nhà quê / Country Porch,
`lofi-desk` Gác xép / Cozy Loft, `desk-work` Thư phòng / Garden Study; the local-only one is "Chill Vibes (cổ điển)" / "Chill Vibes (classic)". Only the
i18n strings changed (ids and saved choices are untouched). Older notes below still use the old names Chill Vibes / Work / Desk Work.

**2026-12-02: new Work artwork, media cache v2.** `lofi-desk` ("Work") got Dung's new videos (`work-scene-lofi-desk.zip`, Veo:
Christmas loft bedroom, boy at a laptop, cat on the balcony in day / night; 720p 24 fps 10 s masters at CRF 10, 1080p = temporary
lanczos). Checked before integrating: 240 frames each, no unexpected jump (the 3 in `rain-day` are lightning), contact sheets
clean; the loop seam of `day` / `night` shows a small pose change (head, hands, cat's ear), like the other scenes. Portrait focus
`52% 50%`. Same URLs as before, so the media cache is now `lofi-media-v2` (`public/sw-media.js` and `core/offlinePlan.ts`, a unit test
keeps them equal) and `sw-media.js` deletes older `lofi-media-*` caches on activate: devices drop the old Work / Chill Vibes files
(and must download the offline pack again). **Waiting:** Dung runs `upscale-scene.mjs --src public/assets/scenes/lofi-desk --suffix
.720 --id lofi-desk`, then `variants('lofi-desk', true)`. 305 unit tests; sw-media, offline, scenes, public e2e passed.

**2026-12-01 (later): third public scene, Desk Work.** `desk-work` (pack `core`, a photoreal study with a glass wall onto a garden,
lamp, laptop, fireplace) from Dung's `lofi-desk-work-scene.zip`. Added as a new scene next to Work, as Dung asked; the zip's own
`AGENT_PROMPT.md` said to replace `lofi-desk`, which was not done (open question for Dung). Public = Chill Vibes, Work, Desk Work;
local adds the classic Chill Vibes. The zip's 1080p / 720p files, posters and thumbnail are used as they came (30 fps, 10 s, heavily
compressed: 0.9-5 MB per 1080p file). `scripts/upscale-scene.mjs` gained `--model realesrgan-x4plus` (photoreal), `--suffix .1080`,
`--denoise`, `--remake-720`, frame-rate detection and chunked upscaling; checked end to end with `--upscaler lanczos` (30 fps,
3840x2160 out). **Waiting:** Dung runs the Real-ESRGAN pass (blocked for the agent), then `variants('desk-work', true)`. 293 unit
tests, scene + public e2e passed. **Not verified:** the AI result, the portrait crop (`46% 50%`) on the real S24 / MatePad.

**2026-12-01: the new Chill Vibes scene and wind chimes.** Dung's own porch scene (`chill-porch`, pack `core`, corgi, cat, wind bell;
four 1280x720 videos he designed) is now the **default scene in every build**: public = Chill Vibes and Work, local = Chill Vibes, Work and
the classic Chill Vibes. Files made by the new `scripts/import-scene.mjs`: 720p = the original stream copied bit for bit (verified by
packet hash), 1080p = lanczos upscale at CRF 16 (the source has no 1080p), poster = first frame. New ambient sound **Chuông gió /
Wind chimes** (`wind-chimes`, made by code, group cozy); first-run mix of the default scene = City rain 20 + Wind chimes 15. 284 unit,
458 e2e passed. **Not verified:** nobody has listened to the wind chimes in the app yet (Dung to audition); the 1080p files (7-10 MB
each) on the MatePad and the porch crop on the real S24 / MatePad (`docs/MANUAL_TESTS.md` 31b).
Later the same day: Dung found the porch soft on his 4K monitor (720p source stretched 3x). Added a 2160p tier
(`core/videoQuality.ts`, used by `SceneStage` and the offline pack) and `scripts/upscale-scene.mjs` (Real-ESRGAN x3 + falling-leaf
removal for `day`). **Waiting:** running Real-ESRGAN was blocked by the agent's permission classifier, so Dung runs the script
himself (command in the final report). **Done:** Dung ran it, checked it on his 4K monitor ("very sharp"), `variants('chill-porch',
true)` is on (he said no extra e2e was needed for it). Then, at his request, the change between variants got a tinted veil
(`core/sceneTransition.ts`, see ARCHITECTURE "Veil between two pictures") so day to rain no longer jumps in colour. Then the wind chimes became a CC BY recording Dung chose ("Chimes.wav" by
juskiddink, Freesound 86277, 80 s loop, credited on the licences page; see ARCHITECTURE "Wind chimes are a recording").

Dung chose to deploy on Cloudflare (2026-11-30). **Done in the repository:** `public/_headers` (security headers, strict CSP,
cache rules, noindex), `docs/DEPLOY.md` (click-by-click, Method A = Wrangler from his computer, no GitHub needed; Method B = Git),
`scripts/smoke-deploy.mjs` (`pnpm smoke <url>`), the public build now also fails if any text file of `dist/` names a local-only
file or pack, `index.html` no longer hard-codes the classic scene's picture (it preloaded `chill-vibes/night.webp`, which does not
exist in the public build), local-only definitions are not in the public bundle, CSP e2e (`tests/e2e/csp.spec.ts`), header unit
tests. The Function and the smoke script were run for real on `wrangler pages dev` with a local D1 (18 passed, 1 warning).
**Not done (needs Dung, nothing can be assumed):** the Cloudflare account / login, the D1 database id in `wrangler.toml`, the
actual deployment, and checking that he may share his own tracks (pack `personal`, DEPLOY.md section 0). **Decided 2026-11-30: local-only packs stay out of the public build** (today only the classic Chill Vibes scene; no feature is lost). After deploying: run
`pnpm smoke`, then the device checks 32-36 in `docs/MANUAL_TESTS.md` and the MatePad viewport (Device check) for the scene crops.

Scene import (2026-12-01, Dung's request): Scenes panel, "Nhập cảnh từ tệp" imports a scene from the device's own files into IndexedDB
(schema v3, store `scenes`), so the classic Chill Vibes can be used on the deployed site and on any device without the files ever being on the
server. See `docs/ARCHITECTURE.md`, "Importing a scene from files on the device".

## Previous state (end of Phase 4)

Phase 4 is **done** (4A presets / share links / offline pack, 4B sync, 4C polish). `pnpm verify` green (**240 unit tests**; it now builds the public and the local bundle), `pnpm test:e2e` green (**441 Playwright tests passed**, 39 skipped by design), Lighthouse 100 / 100 / 100 / 91, initial JS about 74 KB gzip (budget 80). Next prompt: `docs/prompts/PHASE_5.md`
(deploy on Cloudflare Pages + D1, mostly Dung's own steps in the dashboards, `docs/DEPLOY.md` to be written there).

Scenes (added after 4C, requested by Dung 2026-11-30): the original **Work** scene (`lofi-desk`, own AI artwork, pack `core`) is the
default in every build; the classic **Chill Vibes** scene moved to pack `local-scenes`, marked `localOnly`, so `pnpm build:public`
leaves it (and its files) out of `dist/` and fails if any is left. New dock button "Cảnh" opens a picker (only when more than one
scene exists); a scene changes only picture and effects, the sound is shared. The new Chill Vibes (dog on the porch, still being
designed) is to be added later as another scene. Details in `docs/ARCHITECTURE.md`, "Scenes, packs and the public build".
The mixer icons are Lucide icons. **Ambient sounds (2026-12-02, Dung's decision):** every ambient sound is a recording in pack
`ambience-sounds` (files `public/assets/ambience/<id>.mp3`), the same in every build, the deployed one included; the wind chimes
keep their CC BY recording (pack `cc-sounds`). The synthetic sounds of 2026-11-30 (`core/ambienceSynth.ts`, `synth:<id>`) are still
supported by the engine but no manifest entry uses them; the build-time sound switch, the pack `own-sounds` and `gentle-rain.mp3`
were removed. Pack ids were renamed on 2026-12-02 (`ambience-sounds`, `local-scenes`).
Also fixed while doing this (found by the test run, not caused by the scenes): Dung's own commit `6cd86df` (new chill music in a folder
per mood, file names with spaces) had made several e2e tests stale and exposed two real bugs: (1) the offline pack never counted a file
whose name has a space as cached (the Cache Storage keys are URL-encoded, the plan was not: `canonicalPath` in `core/offlinePlan.ts`),
(2) a long track title or the shuffle / repeat buttons could push the mixer's top card wider than the panel (`MixerPanel.svelte`).
The music tests now take titles, folders and artists from the manifest instead of "Chill N".

What 4C added (details in `docs/ARCHITECTURE.md`, "Polish (Phase 4C)"):

- **Automatic day / night** (Settings, default off): follows the device clock (day 06:00-17:59); the dock button, a preset or a mix
  link set it by hand and turn the automatic mode off. Pure logic in `core/dayNight.ts`.
- **First-run hints**: three dismissible cards pointing at the dock buttons (mixer, focus, day / night), shown once, can be shown
  again from Settings. They load lazily (about 1 KB gzip) and only until seen.
- **Packaging**: app version (0.4.0) and build date at the bottom of Settings; the asset packs and their licences are listed under
  Music and licences; README brought up to date; the production build is what every e2e test runs against, plus a test that the
  manifest, service worker and icons are served and that loading the page produces no console error or 4xx response.
- **Not done**: MatePad crops and panel proportions (need the real CSS viewport from Settings, Device check; the stand-in is
  1100x733), Kanban board and QR code (not requested), a scene picker (there is only one scene).

## Previous state (end of Phase 4B - sync)

Stages **4A and 4B are done** and wait for Dung's review. `pnpm verify` green (**226 unit tests**), e2e green (see the final
report for the count). Initial JS about **71.7 KB gzip** (budget 80). The sync code is a lazy chunk (about 3.5 KB gzip, only loaded
when a code is saved or the Sync screen opens).

What 4B added (details in `docs/ARCHITECTURE.md`, "Share-code sync"):

- **Sync** (Settings, "Đồng bộ thiết bị"): create a code (first device) or join with a typed code or a `#sync=` link; synced:
  tasks, tags, checklist, daily ticks, sessions, presets, and the pomodoro settings + language as one record. Automatic (start-up,
  4 s after a change, back online, tab visible) plus "Sync now"; disable on this device; "delete data on the server".
- **Server** in the repository, **not deployed**: `functions/api/sync.ts` (Pages Function) calls `worker/handler.ts`;
  `worker/schema.sql`; `wrangler.toml` (the D1 id is a placeholder). The real SQL is tested on SQLite (`node:sqlite`) in
  `tests/core/syncServer.test.ts`. Deploying needs Dung's Cloudflare account: that is Phase 5 (`docs/DEPLOY.md` is still to be written).
- Without the deployed endpoint the screen says the server answered in a way the app does not understand (the dev server answers every
  path with the page); the rest of the app is unaffected.

Decisions recorded with Dung (2026-11-29): presets do not store a track; the offline pack keeps the current device's video quality;
"delete downloaded media" clears the whole media cache; no QR code in 4B (text code and link only; a QR could be a 4C extra); media
stays in the project (66 MB, largest file 10.4 MB, under Pages' 25 MiB per file; R2 only if the library grows to hundreds of MB).

Not verified / open: sync on a real Cloudflare deployment (the function did run locally on wrangler + miniflare D1, see ARCHITECTURE), real two-device use (`docs/MANUAL_TESTS.md` items 20-24), share links
from a messenger on the phone, the offline pack on S24 / MatePad (items 16-19). Stage **4C** (polish) is not started;
`docs/prompts/PHASE_5.md` is to be written at the end of Phase 4.

## Previous state (end of Phase 4A)

Stage **4A is done** and waits for Dung's review (the Phase 4 prompt asks for a pause between stages). `pnpm verify` green
(**22 tests in `tests/core/phase4a.test.ts`**, all unit tests green), `pnpm test:e2e` green (see the final report for the exact
count). Initial JS ≈ **69.5 KB gzip** (budget 80; presets, offline pack and backup logic are lazy chunks: PresetsSection 1.9 KB,
presets store 1.1 KB, OfflineSettings 2.9 KB).

What 4A added:

- **Presets** (mixer panel, `lib/presets/PresetsSection`, lazy; logic in `core/presets.ts`): save the current mix under a name,
  apply it with one tap (ramped volume changes, the scene follows the rain rule), rename, delete with Undo, the active preset is
  marked. A preset stores `{timeOfDay, mood, master, music, shuffle, repeat, ambience}` and deliberately **no track**: applying
  keeps the playing track when it is already in the preset's mood (tunable default, ask Dung). Records are sync-ready
  (`id`, `updatedAt`, `deletedAt`) in the new IndexedDB store `presets` (**schema v2**, `lib/data/schema.ts`: migrations only add
  stores) and travel in the backup file (`presets` list, `counts.presets`; older files without it still import).
- **Share link** (`core/presetShare.ts`): "copy link of current mix" / per-preset "copy link" → `#mix=<base64url of compact JSON>`
  (≤ 4000 chars, version `v: 1`). Opening it shows the normal start tap, then applies the mix and says so in a toast; the hash is
  removed from the address bar. `decodeShare` never throws: garbage, oversized, wrong-version or hostile input → "invalid link"
  toast and nothing changes; unknown moods / ambience ids are dropped, numbers clamped. If the clipboard is denied the link is
  shown in a field to copy by hand. The link logic is only imported when the hash is present.
- **Offline pack** (Settings → "Dùng ngoại tuyến", `lib/offline/*`, plan in `core/offlinePlan.ts`): lists every music, ambience
  and scene-video file from the manifests (video at 1080p, 720p on phones), sizes by `HEAD`, "download all" fetches each file in
  full (concurrency 2) so `public/sw-media.js` stores it in `lofi-media-v2`; progress bar, pause / resume (cached files are
  skipped), a failed file does not stop the rest and is counted with a retry, "delete downloaded media" = `caches.delete`. A
  storage estimate is shown here and in Device check. Without a service worker (dev server) the button is disabled with a hint.
- Tests: unit (presets, share-link incl. hostile input, offline plan, schema migration, presets in backups) and e2e
  (`presets.spec.ts`, `presets-more.spec.ts`, `offline.spec.ts`: v1 → v2 IndexedDB migration, share link into a fresh browser
  context, full download then offline range reads, pause / resume, injected 404 for one file, no-service-worker case).

Not verified / open: share links opened from a messenger app on the phone; offline use after the pack on the S24 / MatePad
(`docs/MANUAL_TESTS.md` items 16-19); whether presets should remember a track; the offline pack caches only the video quality of the
current device. Stages **4B (share-code sync, Cloudflare Pages Function + D1, needs Dung's Cloudflare account)** and **4C (polish)**
are not started. `docs/prompts/PHASE_5.md` is to be written at the end of Phase 4.

## Previous state (end of Phase 3)

Phase 3 is **done** (3A pomodoro / todo / storage, then 3B statistics / history / backup). `pnpm verify` green (**159 unit
tests**), `pnpm test:e2e` green (**297 Playwright tests passed**, 3 skipped by design). Initial JS **65.6 KB gzip** (budget 80;
the Stats panel ≈ 5.8 KB, Data settings ≈ 2.9 KB and the backup logic ≈ 2.8 KB are lazy-loaded). Next prompt:
`docs/prompts/PHASE_4.md` (presets + share links + offline pack, sync, polish).

What 3B added:

- **Statistics** (`history/StatsPanel`, lazy): tiles (Today, Streak, All time), Week | Month with previous / next arrows, period total, %
  vs the previous period (cut to the same number of days while the period runs), SVG bar chart (transform-only animation), by
  tag (a task with several tags counts fully for each; "untagged"; "free sessions"), most focused tasks (deleted / archived
  tasks keep their name). **Details** tab: 12-week heatmap, focus by hour of day, longest streak, average per active day, active
  days. **History** tab: sessions by day (newest first, 14 days then "show older"), delete one (tombstone) with Undo.
  Pure code in `core/statsExtra.ts` (+ `core/stats.ts`); 10 000 sessions compute in well under 100 ms (unit-tested).
- **Backup** (Settings → Data and backup, `ui/DataSettings`, `core/backup.ts`): export JSON (`format: "lofi-focus"` v1: tasks,
  tags, checklist, daily ticks, sessions, tombstones included, settings for information only), export sessions as CSV (UTF-8 BOM,
  formula-safe), import JSON **or a Cà Chua `cachua-todo` v1 file** with a preview of what will change before applying, merge by
  id (strictly newer `updatedAt` wins, ties keep the local copy, so importing twice changes nothing), malformed records dropped
  and counted, optional "also restore items deleted on this device" (stamps revived records newer than the local tombstones),
  "delete all session history" behind a confirmation (tombstones, tasks untouched).
- **Repeat-one** in the mixer (`lofi.mix` gained `repeat`; older files load as off); the media element loops the track.
- Found by the new tests: `$state` objects are Svelte proxies and **IndexedDB cannot clone them** — the import preview state
  was silently failing to write; fixed with `$state.raw` plus a `$state.snapshot` guard in the data store's writes.

**Chime / vibration buttons (user request):** the timer tab has two round toggles, Chuông and Rung (same settings as Settings →
Pomodoro; Rung is disabled where the browser cannot vibrate). What fires at the end of a phase is decided by the pure
`core/endCues.planCues`: chime and vibration follow their switches; a visible cue is always guaranteed while the page is
visible — the screen edges glow three times (`FocusFlash`, opacity only) and the time pulses; with both off **and** motion off
(reduced motion / Battery saver) the end-of-phase message is forced instead. A system notification still needs the page to be
hidden / unfocused. **Latent bug fixed:** `lib/ui/css.ts` `cssMs()` always returned 0 (the tokens are `calc(420ms * var(--motion))`
and were parsed as text), so the sheet / overlay / crossfade timers and the timer widget's slide ignored their durations since
Phase 1; it now reads the browser's computed `transition-duration`. Tests: 5 unit (`tests/core/endCues.test.ts`), 7 e2e.

Not verified / open: the same device checklist as 3A for real devices (`docs/MANUAL_TESTS.md`); Dung's real Cà Chua export file
was not available, the importer was tested with files built from `core/transferLogic` types (ask Dung for a real one); Kanban
board not built; tag deletion has no UI.

## Previous state (end of Phase 3A)

Phase 3 is delivered in two stages (`docs/prompts/PHASE_3.md`). **3A (pomodoro + todo + storage) is done and verified**:
`pnpm verify` green (**137 unit tests**), `pnpm test:e2e` green (**229 Playwright tests passed**, 3 skipped by design;
58 per viewport × 4). Lighthouse (mobile, `pnpm preview`): **100 / 100 / 100 / 91**, LCP 1.3 s, TBT 10 ms. Initial JS
**60.2 KB gzip** (budget 80; Phase 2 was 45.6 KB): the Focus / Todo screens and the Pomodoro settings are lazy-loaded
(`FocusPanel` chunk ≈ 8 KB gzip).

What 3A added:

- **Storage** (`lib/data/db.ts`): a ≈ 120-line typed IndexedDB layer instead of Dexie (Dexie ≈ 30 KB gzip for five `getAll` /
  `put` calls). Schema v1, five stores — `tasks` (tag ids embedded, matching `core/transferLogic`'s `TaskRec`), `tags`, `items`
  (checklist), `checks` (daily ticks, key `taskId:date`), `sessions` — all sync-ready (string id, `updatedAt`, `deletedAt`
  tombstones). Memory fallback when IndexedDB is unavailable (the Todo screen warns). `lib/data/data.svelte.ts` keeps
  everything in memory and writes through. `lib/data/today.svelte.ts` flips the local day key at midnight so daily tasks reset.
- **Settings v3** (`core/settingsStorage.ts`, `core/pomodoroSettings.ts`): `pomodoro` group (25/5/15, long break every 4,
  auto-start, auto-music, chime, vibration, overlay, notify, auto-archive days) + `autoImmersive`; v1/v2 data still loads.
- **Timer** (`core/timerMachine.ts` + `lib/focus/*`): pure transitions (only a completed focus phase records a session; skip
  / reset never do; long break after N; silent recovery after reopening), `endAt`-based, woken by a Web Worker
  (`timer.worker.ts`: a 250 ms tick while visible + one "due" message; timer fallback without Workers). State in
  `lofi.active`; sessions in IndexedDB; the session is recorded against the task selected at completion. Cues: chime
  (`AudioEngine.playChime`, follows master volume), `navigator.vibrate`, system notification (`showNotification` through the
  service worker registration, constructor fallback; asked from the Settings switch), end-of-phase overlay.
- **UI**: Focus panel with two tabs (Timer / To-do) in the existing sheet / floating panel; clock chip while a phase runs;
  immersive mode (dock fades after 5 s of no input, any input brings it back); full-screen flip clock; task picker (open tasks
  only, "today" first, accent-insensitive search); Todo with Today / Daily / Seasonal / Backlog / Archive views, quick add,
  tags (10 colours), checklist, due dates, priority, estimate, per-task session totals, archive + reuse, soft delete with a 5 s
  Undo, auto-archive. Settings → Pomodoro.
- **Fixed on the way** (found by the new tests): `bind:value` on a number input gives a number (the task form could not save an
  estimate); the quick-due options had duplicate keys on Sundays (Svelte `each_key_duplicate` crashed the form); the bottom
  sheet's body was taller than the visible part at the peek / half snaps, so its last rows were unreachable (and
  `scrollIntoView` shifted the whole page): the body now leaves the off-screen part out of its box and `#app` is
  `overflow: clip`; `Segmented` buttons are now ≥ 44 / 48 px tall.

**3A follow-up fixes (user review):** the Todo view chips now wrap instead of scrolling sideways (the last views were clipped);
the bottom dock on phones no longer overflows (buttons share the width equally, no fullscreen button on phones, tablet-portrait
dock up to 640 px, captions ellipsize); new `TimerWidget` — a compact card (time, progress bar, cycle dots, reset / pause /
skip) that slides in at the bottom of the scene while a phase runs or is paused and the Focus panel is closed, sits above the
dock in portrait, steps aside for another panel's bottom sheet, and slides out on reset / when the Focus panel opens
(Svelte `fly` = transform + opacity only; no motion with Battery saver). Tests: dock fit, widget behaviour, all five Todo views
visible. 248 e2e (245 run).

Deviations from `PHASE_3.md` (on purpose): Dexie replaced by the small IndexedDB layer; tags are embedded in the task record
(no `taskTags` store) because `core/transferLogic` already models them that way; Todo lives as a tab inside the Focus panel
(the dock stays at 4 + 2 buttons).

NOT done in 3A (unverified or later): the **Kanban board** (desktop only, cuttable by plan — not built); tag deletion in the
UI (`data.removeTag` exists and is tested through `core`); Stats / History / backup (3B); real devices — notifications and chime
with the screen locked, timer drift in a background tab on the S24 / MatePad, the flip clock on the 3:2 tablet (see
`docs/MANUAL_TESTS.md`). Chime and notification are not heard / seen in headless tests (they are stubbed / state-checked).

## Previous state (end of Phase 2)

Working and verified: `pnpm verify` green (**98 unit tests**), `pnpm test:e2e` green (**124 Playwright tests** = 31 per
viewport × phone / tablet-landscape / tablet-portrait / desktop; 3 are skipped by design: the service-worker spec is
viewport-independent and runs on `desktop` only). Run with a real Chrome (`PW_CHROME=...`).

**Phase 2 addendum (jazz + track picker):**

- 3 jazz tracks added in a new pack `cc-music` (Free Music Archive, picked by all-time downloads among jazz-tagged tracks whose
  licence allows reuse): _If I Can't Dance It's Not My Revolution_ (Quantum Jazz, CC BY-SA 3.0, 8:04), _Backed Vibes Clean_ and
  _AcidJazz_ (Kevin MacLeod, CC BY 3.0). They keep their source titles (`TrackDef.title / artist / license / sourceUrl`); the
  first jazz tracks kept "Jazz 1…3". The two most downloaded jazz tracks ("when", CC BY-NC-ND; "Shackles", CC BY-NC-SA) were skipped
  because NC would block a public deploy. Jazz now has 6 tracks (+25 MB in `public/assets/music`).
- `TrackDef.gainDb` loudness trim (measured RMS: first jazz set ≈ -16.4 dB; Quantum Jazz -23.2 → +4 dB, AcidJazz -19.1 → +2 dB,
  Backed Vibes -14.8 → -1.5 dB), applied by a `trimGain` node in the engine.
- Mixer: the track name is a button that drops down a track list (title, author · licence, duration, current track marked);
  Escape / outside tap / picking closes it. Settings → "Nhạc và giấy phép" lists credits with links (CC BY attribution).
- Unverified: whether the three new tracks _sound_ good as lofi focus music (picked by download count, not by ear), and the
  gain trims are by measurement, not by ear.

- **Phase 1 (unchanged in behaviour):** Vite 8 · Svelte 5 · TS 6 · scene crossfade · start overlay · dock · bottom sheet /
  floating panel · VI/EN · Battery saver · Device check · PWA install + update prompt · `src/core` ported from Cà Chua.
- **Audio engine** (`src/lib/audio`): one lazily created `AudioContext` unlocked by the start-overlay tap, music through
  `<audio>` → `MediaElementSource`, 15 ambiences as gapless `AudioBufferSource` loops with per-sound gain, click-free
  ramps, LRU buffer cache (≤ 6 decoded), graceful failure. Reactive facade `audio` (`audio.svelte.ts`). Details and
  diagrams: `docs/ARCHITECTURE.md` → "Audio (Phase 2)".
- **Music:** moods Chill / Jazz / Sleepy, shuffle (default on, never the same track twice in a row), next / previous (real
  history in shuffle), auto-advance, next track preloaded, 400 ms fade on mood / manual change.
- **Mixer UI** (`MixerPanel.svelte`, inside the existing panels): mood switch, transport, master + music sliders, 4 groups ×
  15 sounds with icon + 0–100 slider, "Mặc định" (suggested mix) and "Tắt hết âm nền". Sticky transport. Custom native
  `<input type="range">` (`ui/Slider.svelte`), ≥ 44 px (48 px coarse) tall, `touch-action: pan-y`.
- **Rain-driven scene:** City rain ≥ 10 % → rain variant, < 5 % → dry, 400 ms debounce (`core/rainLogic`); day/night toggle
  while raining keeps the rain variant. `SceneStage` was hardened (see below).
- **Persistence:** `lofi.mix` v1 (`core/mixStorage`), 300 ms debounce + flush on `pagehide`; first run = scene
  `suggestedMix`. `lofi.settings` is now v2 (+ `keepAwake`), older data still loads.
- **Media Session** (title "Chill 2", artist "Lofi Focus", artwork, play / pause / prev / next) and **Wake Lock** switch in
  Settings (off by default, disabled with a hint when unsupported).
- **Service worker media cache** (`public/sw-media.js`): Workbox `runtimeCaching` could not fill the cache from media-element
  Range requests, so media is cached by a small hand-written handler (cold Range → stream + background fill; warm → 206
  slices). Tested for 206 / 416 / whole file / real `<audio>` seek.

Measured (headless Chrome, `pnpm preview`):

| Metric                                      | Phase 1           | Phase 2                                       |
| ------------------------------------------- | ----------------- | --------------------------------------------- |
| Initial JS (gzip)                           | 34.9 KB           | **42.8 KB** (budget 80)                       |
| CSS (gzip)                                  | 3.4 KB            | 4.1 KB                                        |
| Precache                                    | 724 KiB           | 755 KiB                                       |
| Lighthouse (mobile): Perf / A11y / BP / SEO | 100/100/100/91    | **100 / 100 / 100 / 91**                      |
| LCP / TBT / CLS                             | 0.8 s / 60 ms / 0 | 1.1 s / 0 ms / 0.001                          |
| Decoded ambience, all 15 at once            | n/a               | 201 MB (cap: 6 buffers ≈ ≤ 104 MB worst case) |
| Loop seams (head/tail silence of decode)    | n/a               | ≤ 1 ms on all 15 (no audible gap expected)    |

Phase 1 review → changes made in Phase 2 (all behaviour-preserving unless noted):

- `SceneStage`: a request for the variant that is already shown now cancels older in-flight switches (rain on → off → on
  quickly could land on a stale video); at rest every non-visible layer is paused (a superseded switch could leave a second
  video decoding); 20 s load timeout so listeners never leak.
- Extracted `lib/data/storage.ts` (localStorage that never throws; used by settings, i18n, mix) and `lib/ui/css.ts`
  (`cssMs('--dur-slow')`, was copy-pasted 3×). `Toggle` got a `disabled` prop. Stray hand-off files at the repo root
  were moved into `docs/` (`PLAN_FULL.md`, `prompts/PHASE_2.md`, `AGENT_BRIEF.md`).
- Workbox media `runtimeCaching` replaced (see above); `clientsClaim: true` so the first visit is already controlled.

NOT done / unverified (do not assume):

- **Real devices.** Nothing has been run on the S24 Ultra or the MatePad, and no real **sound** was heard (headless Chrome has
  no audio output; tests assert state, DOM, network and decoded data). Dung runs `docs/MANUAL_TESTS.md` (12 items).
  Particularly unknown: autoplay and background playback on Android Chrome, lock-screen controls, Wake Lock behaviour,
  audible clicks at loop seams (Wind has the largest sample jump at its seam: 0.06 vs ≈ 0.002 typical).
- The MatePad CSS viewport is still unmeasured (e2e uses 1100×733 as a stand-in); video focal points are unchecked on 3:2.
- **Defaults are guesses, tunable:** master 70, music 60, first-run mix = City rain 20 + Fireplace 15. Because City rain ≥ 10 %
  drives the scene, the very first scene is rainy. If Dung dislikes that, change `suggestedMix` in `src/content/scenes.ts`.
- `index.html` preloads `night.webp`, but the first paint is `rain-night.webp` when the saved/suggested mix is rainy (small
  wasted preload; LCP still 1.1 s).
- First play of an uncached media file downloads it twice (stream + background fill). Offline works only for files played at
  least once; the explicit offline pack is Phase 4.
- The environment used for this phase had Node 18 as the system Node; Node 22 (portable) was used. The repo needs Node ≥ 20.
- `.git` was not present in the working folder, so no commits were made (see the report).
- Icons are still a placeholder (`public/favicon.svg`); `assets-src/` (raw source files) is not in git.

## Phase 3B task (done — kept for reference): stats, history, backup

3B was: the Stats panel (`core/stats`: three tiles, Week | Month with previous / next, % vs previous period, SVG bars,
by tag, top tasks; optional "Details" tab), History (sessions by day, delete a mis-recorded one with undo), JSON / CSV export,
JSON import (merge by id, idempotent), the Cà Chua `cachua-todo` v1 importer (`core/transferLogic`), "delete all history" with a
confirmation, a 10 000-session stats timing test (< 100 ms), then `docs/prompts/PHASE_4.md`. Lazy-load the Stats chart.

## Original Phase 3 task: pomodoro, todo, stats (F4–F6)

Full ready-to-paste prompt: **`docs/prompts/PHASE_3.md`** (3A pomodoro + todo, 3B stats + import/export, delivered in two stages).
Summary: `focus.svelte.ts` wiring `core/timerLogic` to storage + a Web Worker timer + Notification/chime/vibrate/Wake Lock;
Dexie schema v1 (tasks, tags, taskTags, checklist, dailyChecks, sessions) with sync-ready fields; Todo panel (daily +
seasonal, tags, checklist, due, archive, soft delete with undo); Stats panel (ported `core/stats`); JSON/CSV export-import
and the `cachua-todo` v1 importer. Out of scope: sync, presets, offline pack, new scenes.

## Report format (to Dung, in Vietnamese)

1. Đã làm gì (3–6 gạch đầu dòng). 2. Cách kiểm tra trên PC / điện thoại / tablet (lệnh + thao tác).
2. Chưa kiểm tra được gì và vì sao. 4. Việc cần Dung làm (đo thiết bị, tài khoản, quyết định).
3. Số liệu: số test, kích thước bundle, điểm Lighthouse. 6. Danh sách commit.
