# Phase 2 prompt — Audio engine, mixer, rain-driven scene

> Paste this whole file as the first message to the coding agent (Claude Code / Claude Desktop) with the repository root as the working directory.

---

You are the implementing engineer for **Lofi Focus**, a lightweight local-first PWA (Svelte 5 + Vite + TypeScript) that rewrites an old vanilla-JS lofi.co clone. Phase 1 (foundation) is finished and committed. You are doing **Phase 2 of 5**.

## 0. Read first, in this order

1. `AGENTS.md` — rules, commands, definition of done. They are binding.
2. `docs/AGENT_BRIEF.md` — "Current state" (what exists, what is NOT verified).
3. `docs/ARCHITECTURE.md` — folder map and key decisions.
4. `docs/PLAN.md` — the 5 phases (you do only Phase 2).
5. Skim: `src/content/*` (manifests), `src/lib/layout/*` (viewport, Dock, PanelHost, BottomSheet, FloatingPanel), `src/lib/scene/*`, `src/lib/data/settings.svelte.ts`, `src/lib/i18n/*`, `src/lib/ui/StartOverlay.svelte`, `src/lib/ui/SettingsPanel.svelte`, `tests/e2e/shell.spec.ts`.

Run `pnpm install && pnpm verify` first and confirm it is green before you change anything.

## 1. Product context

- Owner / only user: **Dung** (Vietnamese). Personal use first; free services only; no accounts; local-first.
- UI languages: Vietnamese (default) and English. All UI text through i18n keys (`vi.ts` is the source of truth, `en.ts` must match; a test enforces it).
- Devices (all use Chrome): PC; Samsung S24 Ultra (phone, ≈412×891 CSS px, DPR 3.5); HUAWEI MatePad 11.5 (tablet, screen 2200×1440, **ratio 3:2**; its CSS viewport is unmeasured, tests use 1100×733 as a stand-in).
- The scene is **Chill Vibes** only (variants day / night / rainDay / rainNight). Assets are lofi.co files kept in pack `lofi-co-legacy` for personal use.
- Original app behaviour you are replacing: plain `<audio>` elements per sound, `loop` attribute (audible gap at the loop point), volume sliders, and a rain slider where ≥ 10 % switched the video to the rainy variants and < 10 % switched back. Only the **City rain** sound drove the video; **Forest rain** did not. Keep that.

## 2. Goal of Phase 2

After tapping "Chạm để bắt đầu" the user hears lofi music, can pick a mood, can mix any of the 15 ambient sounds with per-sound volume, and raising the rain sound switches the scene to its rain variant. Settings persist across reloads. Lock-screen / media-key controls work. No pomodoro, todo, stats, sync or new art in this phase.

## 3. Detailed requirements

### 3.1 Audio engine — `src/lib/audio/`

Create a small, well-separated engine. Pure, testable logic goes to `src/core/` (no DOM, no `Date.now()` inside, no UI strings); browser glue goes to `src/lib/audio/`.

- **One `AudioContext`**, created lazily and `resume()`d from the start-overlay tap (there is a TODO in `StartOverlay.svelte`). Handle `suspended`/`interrupted` states (iOS/Android) by resuming on the next user gesture and on `visibilitychange`. Provide a `ready` reactive flag.
- **Graph**: `music → musicGain ┐` and `each ambience → ambGain_i ┐ → masterGain → destination`. Master and music volumes are separate from per-ambience volumes.
- **Music**: an `<audio>` element + `MediaElementAudioSourceNode` (so streaming starts fast and memory stays low). Source list = `tracksOfMood(mood)` from `src/content`. Features: play/pause, next, previous, shuffle (default on), switch mood without a hard cut (short fade, ≈ 400 ms, using `gain.setTargetAtTime`), auto-advance on `ended`, **preload the next track** (a second hidden `<audio>` or `preload`/`load()` on the upcoming src), and never play the same track twice in a row in shuffle mode (pure helper in `src/core`, tested).
- **Ambience**: fetch + `decodeAudioData` **lazily on first use** and play with `AudioBufferSourceNode` with `loop = true` for **gapless** loops. Per-sound `GainNode`; all volume changes via `setTargetAtTime` (≈ 40–80 ms time constant) so there are no clicks or zipper noise. Volume 0 ⇒ stop the source node (keep the decoded buffer for a while). **Memory budget**: decoded PCM is large (a 60 s stereo 44.1 kHz clip ≈ 21 MB; the 15 files total ≈ 10 MB of MP3 but several hundred MB decoded), so cache decoded buffers with an LRU limit (e.g. keep at most 6 decoded, and always the ones currently audible); release the rest. Decode errors must be swallowed gracefully (the slider returns to 0, no crash, an `console.warn` is fine).
- **Never throw into the UI.** Network errors (offline, 404), autoplay blocks and decode failures degrade silently to "that sound does not play".
- **Tab/background behaviour**: audio keeps playing when the tab is hidden (that is the point); the video stops (already implemented). Do not leak `requestAnimationFrame`/timers while hidden.
- Expose a typed reactive facade (Svelte 5 class in `audio.svelte.ts`, same style as `i18n`/`settings`): `ready`, `playing`, `mood`, `track`, `masterVolume`, `musicVolume`, `ambienceVolume(id)`, and methods to change them. UI never touches Web Audio nodes directly.

### 3.2 Rain-driven scene

- Ambience entries with `drivesRain: true` (currently only `city-rain`) control `sceneState.raining`.
- Hysteresis: **on when volume ≥ 10 %, off when < 5 %**, with a **400 ms debounce** so dragging the slider across the threshold does not flicker. Implement as a **pure function in `src/core/rainLogic.ts`** (state in, state out, time passed in) with thorough unit tests (rising, falling, between-threshold stays, debounce, rapid wiggle).
- `SceneStage` already crossfades when `variantKey` changes; verify day→rainDay and night→rainNight both work, including toggling day/night while raining. Keep at most 2 decoding videos.

### 3.3 Mixer UI — inside the existing panel system

Do **not** build new panel chrome. Replace the `ComingSoon` for the `mixer` panel in `PanelHost.svelte` with a `MixerPanel` (in `src/lib/audio/` or `src/lib/ui/`).

Contents, top to bottom:

1. **Now playing / transport**: mood selector (Chill, Jazz, Sleepy — keys `mood.*` exist), track name (e.g. "Chill 2": build from `mood.*` + `index`, add a key if needed), previous / play-pause / next, shuffle toggle.
2. **Volume**: master and music sliders.
3. **Ambience**: 4 groups (`ambience.group.*`) × sounds, each a row with the icon (`def.icon`), the name (`def.nameKey`) and a slider 0–100. Rows with volume > 0 should be visually "active" (accent colour) and, nice to have, sorted/pinned at the top of their group is **not** wanted — keep order stable.
4. A **"Mặc định / Reset"** action that sets the scene's `suggestedMix` (and a clear way to silence all ambience).

UX requirements:

- Sliders: custom-styled `<input type="range">` (keeps native keyboard + a11y), hit area ≥ 48 px high on touch, visible focus ring, `aria-label` with the sound name, value announced as a percentage.
- Must be comfortable on: S24 portrait (bottom sheet, scroll inside), MatePad 3:2 portrait (bottom sheet ≤ 560 px wide) and landscape (floating panel ≈ 340–420 px), desktop. The list scrolls; transport stays reachable (sticky header inside the panel body is fine).
- Slider dragging must not drag the bottom sheet: `touch-action: none`/pointer capture on the slider, and the sheet only drags from its handle (already so — keep it that way).
- Use only `transform`/`opacity` for animation, respect `--motion`.
- All text via i18n, **both languages**, no hardcoded strings.

### 3.4 Persistence — versioned localStorage

- Key `lofi.mix`, shape `{ v: 1, mood, trackId?, master, music, shuffle, ambience: Record<id, number> }`. Validate on load: unknown ids dropped, numbers clamped to 0–100, corrupt JSON ⇒ defaults. Write is debounced (~300 ms) and also flushed on `pagehide`. Put the pure load/validate/serialize in `src/core/mixStorage.ts` with tests (including corrupt and future-version inputs).
- **First run only** (no stored mix): apply `scene.suggestedMix`.
- Do not autoplay audio on load: audio always starts from the start-overlay tap. Restoring the mix means restoring slider values/mood, then playing on tap.

### 3.5 Media Session + Wake Lock

- **Media Session**: set metadata (title = track label, artist = "Lofi Focus", artwork = existing icons) and action handlers `play`, `pause`, `previoustrack`, `nexttrack`. Keep `playbackState` in sync. Guard with `'mediaSession' in navigator`.
- **Wake Lock**: a toggle in Settings ("Giữ màn hình sáng" / "Keep screen awake", off by default). Acquire `navigator.wakeLock.request('screen')` when enabled and the page is visible; re-acquire on `visibilitychange`; release when disabled. Hide/disable the toggle with a short hint when unsupported (the Device check already reports support). Persist in the existing settings store (bump its version safely).

### 3.6 Service worker / caching

- Music and ambience are runtime-cached (`CacheFirst`, range requests enabled) — verify playback and seeking still work **through the service worker** in `pnpm preview` (a common failure: partial 206 responses). If a fix is needed, make it in `vite.config.ts`.
- Do not precache the MP3s (47 MB). The explicit offline pack is Phase 4.

## 4. Testing requirements

- **Unit (Vitest)**: `rainLogic`, `mixStorage`, shuffle/next-track picker, volume↔gain mapping (use a perceptual curve, e.g. `gain = (v/100)^2`, and test endpoints/monotonicity), LRU buffer cache policy, any other pure logic. No Web Audio in unit tests — abstract it behind small interfaces and fake them.
- **E2E (Playwright, existing 4 viewport projects)** — headless Chrome has no audio device, so assert **state and DOM**, not sound:
  - open mixer; slider is operable by touch/mouse and keyboard; ≥ 48 px hit height on coarse pointer;
  - moving City rain ≥ 10 % switches the playing `<video>` src to a `rain-*` file; back below 5 % switches back (allow for the debounce + crossfade);
  - mix survives reload (slider value restored); corrupt `lofi.mix` falls back to defaults without errors;
  - language switch updates mixer labels instantly;
  - no console errors, no horizontal overflow, bottom sheet does not move while dragging a slider.
  - Stub `AudioContext`/`HTMLMediaElement.play` via `page.addInitScript` where needed.
- Keep the existing 24 e2e tests green. Keep `pnpm verify` green. Run `pnpm test:e2e` (set `PW_CHROME=/path/to/chrome` if Playwright browsers are not installed).
- Re-run Lighthouse on `pnpm preview` (Phase 1 baseline: Performance 100 / Accessibility 100 / Best Practices 100 / SEO 91; LCP 0.8 s; JS 35 KB gzip) and **do not regress below Performance 90**. Initial JS must stay < 80 KB gzip: load the audio engine lazily (dynamic `import()` on the start tap) if needed.

## 5. Constraints (recap, do not violate)

- Svelte 5 runes only; shared state in `*.svelte.ts` classes. No new runtime dependencies unless clearly justified (you should need none).
- `src/core` stays pure: no DOM, no Svelte, no UI strings (return keys or take `Translate`). The test `tests/i18n-core.test.ts` will fail if you hardcode accented strings in core.
- Animate only `transform`/`opacity`; no `backdrop-filter` over video; at most 2 decoding videos; respect Battery saver and `prefers-reduced-motion`.
- Touch targets ≥ 44 px (≥ 48 px coarse). Layout via `<html data-layout data-orient data-panel>` and tokens, never device names.
- Write code, comments, identifiers and commit messages in **English**.
- Make small, focused commits (e.g. "audio: engine", "audio: mixer UI", "scene: rain hysteresis"). Do not rewrite Phase 1 modules beyond what is necessary; if you must, say why in the report.

## 6. Out of scope

Pomodoro/timer UI, todo, stats, sync, Dexie, presets, offline pack, new scenes/art, deployment. Placeholders for Focus/Stats panels stay as they are.

## 7. Definition of done

- `pnpm verify` and `pnpm test:e2e` green; Lighthouse re-measured and recorded.
- Both languages complete; no console errors.
- `docs/AGENT_BRIEF.md` updated: "Current state (end of Phase 2)" and a "Phase 3 task" section (pomodoro + todo + stats as described in `docs/PLAN.md`), listing anything unverified.
- `docs/ARCHITECTURE.md` updated for the audio engine (graph, caching policy, memory policy).
- Create `docs/prompts/PHASE_3.md` in the same format as this file for the next phase (Phase 3A pomodoro, 3B todo + stats + import of Cà Chua exports), based on `docs/PLAN.md` and the Cà Chua port already in `src/core`.

## 8. Things you must NOT guess — ask Dung (in Vietnamese) or list in the report

- Real-device behaviour: audio on S24 Ultra Chrome (autoplay, background, lock-screen controls) and MatePad Chrome. You cannot test these; write a short **manual test checklist** (≤ 12 items) Dung can run on each device and put it in `docs/MANUAL_TESTS.md`.
- Whether the default music volume / default ambience mix feels right (subjective): pick sensible defaults (master 70, music 60, suggested mix from the manifest) and flag them as tunable.

## 9. Final report — **write it in Vietnamese**, for Dung

Keep it short and concrete:

1. **Đã làm gì** (3–6 gạch đầu dòng, theo yêu cầu 3.1–3.6).
2. **Cách kiểm tra** trên PC / S24 Ultra / MatePad (lệnh + thao tác cụ thể; trỏ tới `docs/MANUAL_TESTS.md`).
3. **Chưa kiểm tra được** gì và vì sao (đặc biệt: âm thanh thật trên thiết bị).
4. **Việc cần Dung làm** (đo/nghe thử trên máy thật, quyết định nào cần chốt).
5. **Số liệu**: số unit test / e2e test, kích thước JS gzip, điểm Lighthouse trước–sau, bộ nhớ ước tính khi bật nhiều âm nền.
6. Danh sách commit.

Do not paste long diffs into the report.
