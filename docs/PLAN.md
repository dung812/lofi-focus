# Plan (5 phases)

Goal: a complete app on the **Chill Vibes** scene — scene + music + ambient mixer + pomodoro + todo + stats + cross-device
sync — packaged and deployed to a free host. Café and Desk scenes are **not** a phase: they are later improvements once the
app is stable.

Constraints: free services only; personal use first; local-first; no accounts; VI default + EN; lofi.co assets kept for now
(pack `lofi-co-legacy`, can be disabled later).

Devices: PC (Chrome), Samsung S24 Ultra (phone, ~412×891 CSS px), HUAWEI MatePad 11.5 (tablet, ratio 3:2, Chrome installed).

## Phase 1 — Foundation (done; this repo)

Vite + Svelte 5 + strict TS, lint/format/tests/e2e, tokens + self-hosted fonts, asset pipeline + manifests, app shell
(scene crossfade day/night, start overlay, dock, panels/bottom sheet, VI/EN), minimal PWA, Cà Chua core ported with tests,
device-check page, docs.

## Phase 2 — Audio + scene (F0–F3)

- Audio engine: music through `<audio>` + `MediaElementAudioSourceNode`; moods (chill / jazz / sleepy), next/prev, shuffle,
  gapless-ish advance, master volume. Unlock the `AudioContext` on the start overlay tap (currently a TODO in `StartOverlay.svelte`).
- Ambient mixer: 15 sounds in 4 groups as gapless `AudioBuffer` loops, per-sound volume; mixer panel UI (phone sheet / tablet+desktop panel).
- Rain-driven scene: sounds with `drivesRain` switch the scene to the rain variants with hysteresis (on ≥ 10 %, off < 5 %, 400 ms debounce).
- Scene `suggestedMix`, persistence of mix/mood/volume (versioned localStorage), Media Session (lock-screen controls), Wake Lock option.
- Acceptance: no audio gaps in loops, volume changes click-free, state survives reload, works after tab backgrounding, tests for the pure parts.

## Phase 3 — Pomodoro, todo, stats

3A: pomodoro (timer state machine from `core/timerLogic`, Worker timer, notifications + end sound, history of completed focus
sessions, link to a task). 3B: todo (daily / seasonal tasks, tags, checklist, due dates, archive, board, import of Cà Chua exports),
stats (periods, bars, streak, byTag, top tasks). Dexie schema with sync-ready fields (see AGENTS.md).

## Phase 4 — Sync, presets, offline, polish

Share-code sync (Cloudflare Pages Function `POST /sync` + D1, LWW by `updatedAt`, tombstones), presets, offline pack for media,
3-device polish (MatePad 3:2 crops, S24 behaviour), packaging.

## Phase 5 — Deployment

Cloudflare Pages + D1, `_headers`, `docs/DEPLOY.md`, smoke tests on the three devices, one week of real use.

## Later (not phases)

Café and Desk scenes, new art/music packs with clear licences, more ambient sounds, themes.
