# Agent brief

Read `AGENTS.md` first (rules, commands, definition of done). This file is the hand-off: what exists, what is verified, what
to build next. **Update the "Current state" section at the end of every phase.**

The full, ready-to-paste prompt for each phase is in `docs/prompts/` (`PHASE_2.md` is done; `PHASE_3.md` is next). The agent
writes the next phase's prompt at the end of its phase.

## Current state (end of Phase 2)

Working and verified: `pnpm verify` green (**98 unit tests**), `pnpm test:e2e` green (**124 Playwright tests** = 31 per
viewport × phone / tablet-landscape / tablet-portrait / desktop; 3 are skipped by design: the service-worker spec is
viewport-independent and runs on `desktop` only). Run with a real Chrome (`PW_CHROME=...`).

**Phase 2 addendum (jazz + track picker):**

- 3 jazz tracks added in a new pack `cc-music` (Free Music Archive, picked by all-time downloads among jazz-tagged tracks whose
  licence allows reuse): _If I Can't Dance It's Not My Revolution_ (Quantum Jazz, CC BY-SA 3.0, 8:04), _Backed Vibes Clean_ and
  _AcidJazz_ (Kevin MacLeod, CC BY 3.0). They keep their source titles (`TrackDef.title / artist / license / sourceUrl`); the
  lofi.co tracks keep "Jazz 1…3". The two most downloaded jazz tracks ("when", CC BY-NC-ND; "Shackles", CC BY-NC-SA) were skipped
  because NC would block a public deploy. Jazz now has 6 tracks (+25 MB in `public/assets/music`).
- `TrackDef.gainDb` loudness trim (measured RMS: lofi.co jazz ≈ -16.4 dB; Quantum Jazz -23.2 → +4 dB, AcidJazz -19.1 → +2 dB,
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
- Icons are still a placeholder (`public/favicon.svg`); `assets-src/` (raw lofi.co files) is not in git.

## Phase 3 task: pomodoro, todo, stats (F4–F6)

Full ready-to-paste prompt: **`docs/prompts/PHASE_3.md`** (3A pomodoro + todo, 3B stats + import/export, delivered in two stages).
Summary: `focus.svelte.ts` wiring `core/timerLogic` to storage + a Web Worker timer + Notification/chime/vibrate/Wake Lock;
Dexie schema v1 (tasks, tags, taskTags, checklist, dailyChecks, sessions) with sync-ready fields; Todo panel (daily +
seasonal, tags, checklist, due, archive, soft delete with undo); Stats panel (ported `core/stats`); JSON/CSV export-import
and the `cachua-todo` v1 importer. Out of scope: sync, presets, offline pack, new scenes.

## Report format (to Dung, in Vietnamese)

1. Đã làm gì (3–6 gạch đầu dòng). 2. Cách kiểm tra trên PC / điện thoại / tablet (lệnh + thao tác).
2. Chưa kiểm tra được gì và vì sao. 4. Việc cần Dung làm (đo thiết bị, tài khoản, quyết định).
3. Số liệu: số test, kích thước bundle, điểm Lighthouse. 6. Danh sách commit.
