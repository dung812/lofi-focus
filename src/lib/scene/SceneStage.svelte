<script lang="ts">
  import { untrack } from 'svelte';
  import { sceneState } from './scene.svelte';
  import { settings } from '../data/settings.svelte';
  import { viewport } from '../layout/viewport.svelte';
  import { cssMs } from '../ui/css';
  import { notifyMediaPlaying } from '../pwa/mediaHint';
  import type { VideoVariant } from '$content';
  import { videoQuality, videoSrc } from '$core/videoQuality';
  import { cssRgb, toneOf, veilPeak, type Tone } from '$core/sceneTransition';
  import {
    HEARTBEAT_MS,
    checkPlayback,
    rebaseWatch,
    type PlaybackSample,
    type WatchState,
  } from '$core/videoWatch';

  /**
   * Hai lớp <video> chồng nhau, chuyển cảnh bằng crossfade opacity (~1.2 s).
   * Chỉ một video đang giải mã ở trạng thái ổn định; video cũ được pause sau khi mờ hẳn.
   * Poster (webp) luôn nằm dưới cùng: hiện ngay khi tải trang (LCP) và là hình dự phòng khi tiết kiệm pin.
   */
  const variant = $derived<VideoVariant | undefined>(sceneState.scene.variants[sceneState.variantKey]);
  const fallback = $derived<VideoVariant | undefined>(
    sceneState.scene.variants.day ?? Object.values(sceneState.scene.variants)[0],
  );
  const current = $derived(variant ?? fallback);
  // Phones play 720p (battery, data); tablets and desktops 1080p, or 2160p when the screen has that many pixels to fill.
  const quality = $derived(videoQuality(viewport.layout, viewport.width, viewport.height, viewport.dpr));
  const srcFor = (v: VideoVariant) => videoSrc(v, quality);
  const objectPosition = $derived(
    viewport.orientation === 'portrait' ? sceneState.scene.focus.portrait : sceneState.scene.focus.landscape,
  );

  let videos: HTMLVideoElement[] = [];
  let active = $state(0); // layer currently shown
  let shownSrc = '';
  let shownPoster = '';
  let switchToken = 0;
  /** A load gives up after this long without any data arriving (offline, missing file); a slow but steady one goes on. */
  const LOAD_TIMEOUT_MS = 20_000;
  /** A switch that is done sooner (cached files) shows no loading hint, so nothing flickers. */
  const LOADING_HINT_DELAY_MS = 400;

  /**
   * The veil between two different pictures (core/sceneTransition.ts): tinted like the incoming picture, it rises over the
   * old video, holds while the videos crossfade, then clears. `rising` picks the transition duration (in or out).
   */
  let veil = $state({ opacity: 0, rising: false, top: '0 0 0', bottom: '0 0 0' });
  const clearVeil = () => {
    if (veil.opacity > 0) veil = { ...veil, opacity: 0, rising: false };
  };

  /** Colours of a poster (a 16 x 9 copy drawn on a canvas), once per poster; null if it cannot be read. */
  const tones: Record<string, Promise<Tone | null>> = {}; // a plain cache, nothing reacts to it
  function toneOfPoster(url: string): Promise<Tone | null> {
    if (!url) return Promise.resolve(null);
    let tone = tones[url];
    if (!tone) {
      tone = new Promise<Tone | null>((resolve) => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => {
          try {
            const canvas = document.createElement('canvas');
            canvas.width = 16;
            canvas.height = 9;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (!ctx) return resolve(null);
            ctx.drawImage(img, 0, 0, 16, 9);
            resolve(toneOf(ctx.getImageData(0, 0, 16, 9).data, 16, 9));
          } catch {
            resolve(null);
          }
        };
        img.onerror = () => resolve(null);
        img.src = url;
      });
      tones[url] = tone;
    }
    return tone;
  }
  const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

  /**
   * Resolves when the first frame is decoded; rejects on a load error, or when no data has arrived for LOAD_TIMEOUT_MS
   * (offline, missing file). Every `progress` event restarts that clock: on a weak connection a first visit can need more
   * than 20 s, and giving up then would leave the chosen scene unchanged with no word.
   */
  function load(video: HTMLVideoElement, src: string): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const done = (err?: Error) => {
        clearTimeout(timer);
        video.removeEventListener('loadeddata', ok);
        video.removeEventListener('error', bad);
        video.removeEventListener('progress', alive);
        if (err) reject(err);
        else resolve();
      };
      const ok = () => done();
      const bad = () => done(new Error('video load failed'));
      const stalled = () => done(new Error('video load timed out'));
      let timer = setTimeout(stalled, LOAD_TIMEOUT_MS);
      const alive = () => {
        clearTimeout(timer);
        timer = setTimeout(stalled, LOAD_TIMEOUT_MS);
      };
      video.addEventListener('loadeddata', ok, { once: true });
      video.addEventListener('error', bad, { once: true });
      video.addEventListener('progress', alive);
      video.src = src;
      video.load();
    });
  }

  /** At rest only the visible layer decodes: pause every other one. */
  function settle() {
    videos.forEach((v, i) => {
      if (v && i !== active && !v.paused) v.pause();
    });
  }

  /** show() calls still running: the watchdog leaves the stage alone meanwhile. */
  let inFlight = 0;

  /**
   * Puts `src` on screen: loads it into the hidden layer, plays it, crossfades. `reload`: the same file again, because the shown
   * video has stopped (see the watchdog below); the fresh layer fades in over the frozen frame.
   */
  async function show(src: string, poster: string, reload = false) {
    inFlight++;
    // Every request invalidates older in-flight ones, including a request for what is already shown
    // (rain on → off → on again quickly must not end up on a stale target).
    const token = ++switchToken;
    let hint: ReturnType<typeof setTimeout> | undefined;
    let videoReady = false;
    try {
      if (src === shownSrc && !reload) {
        settle();
        clearVeil();
        return;
      }
      // A change the person asked for (not the first picture, not a silent reload by the watchdog): say so if the video takes
      // long to arrive. Only the loading counts, not the veil, which always takes its fixed time.
      if (shownSrc && !reload)
        hint = setTimeout(() => {
          if (token === switchToken && !videoReady) sceneState.loading = true;
        }, LOADING_HINT_DELAY_MS);
      const next = 1 - active;
      const incoming = videos[next];
      if (!incoming) return;
      // A different picture (not the first one, not the same picture in another quality): veil it while it changes.
      let veilUp = Promise.resolve();
      const veilIn = cssMs('--dur-veil-in');
      if (shownSrc && poster !== shownPoster && veilIn > 0) {
        const [from, to] = await Promise.all([toneOfPoster(shownPoster), toneOfPoster(poster)]);
        if (token !== switchToken) return;
        const peak = veilPeak(from, to);
        if (peak > 0 && to) {
          veil = { opacity: peak, rising: true, top: cssRgb(to.top), bottom: cssRgb(to.bottom) };
          veilUp = wait(veilIn);
        }
      }
      try {
        const loaded = load(incoming, src).then(() => {
          videoReady = true;
          clearTimeout(hint);
          if (token === switchToken) sceneState.loading = false;
        });
        await Promise.all([loaded, veilUp]);
        if (token !== switchToken) return; // a newer request took over
        // play() can stay pending (no data ever comes): do not let that block the stage, the watchdog takes it from there.
        await Promise.race([incoming.play().catch(() => undefined), wait(LOAD_TIMEOUT_MS)]);
        if (token !== switchToken) return;
        shownSrc = src;
        shownPoster = poster;
        active = next;
        setTimeout(
          () => {
            if (token !== switchToken) return;
            settle();
            clearVeil();
          },
          cssMs('--dur-crossfade') + 80,
        );
      } catch {
        // Load error (offline, missing file): keep the current scene, the poster stays underneath.
        if (token === switchToken) {
          settle();
          clearVeil();
        }
      }
    } finally {
      inFlight--;
      clearTimeout(hint);
      // the newest request decides; an older one that was overtaken leaves the hint to it
      if (token === switchToken) sceneState.loading = false;
    }
  }

  $effect(() => {
    const v = current;
    if (!v || settings.batterySaver) return;
    const src = srcFor(v);
    const poster = v.poster;
    untrack(() => void show(src, poster));
  });

  /*
   * Watchdog (core/videoWatch.ts). When Chrome's GPU process restarts (sleep, display off, driver reset), a video decoding at
   * that moment stops for good with a decode error and its last frame stays on screen while sound and timer go on. So the shown
   * video is looked at on its `error` event, when the tab comes back and every few seconds while the tab is visible; a stopped
   * one is played again or loaded again.
   */
  let watch: WatchState | null = null;
  let watchedLayer = -1;
  let heartbeat: ReturnType<typeof setTimeout> | undefined;

  const sample = (v: HTMLVideoElement): PlaybackSample => ({
    at: performance.now(),
    time: v.currentTime,
    paused: v.paused,
    errorCode: v.error?.code ?? null,
    loading: v.networkState === HTMLMediaElement.NETWORK_LOADING,
  });

  function checkVideo() {
    const v = videos[active];
    const wanted = current;
    if (!v || !wanted || !shownSrc || inFlight > 0 || document.hidden || settings.batterySaver) return;
    const s = sample(v);
    if (watchedLayer !== active) {
      watch = rebaseWatch(watch, s);
      watchedLayer = active;
    }
    const r = checkPlayback(watch, s);
    watch = r.state;
    if (r.action === 'play') void v.play().catch(() => undefined);
    else if (r.action === 'reload' && r.reason) {
      sceneState.noteRecovery(r.reason, Date.now());
      void show(srcFor(wanted), wanted.poster, true);
    }
  }

  function beat() {
    clearTimeout(heartbeat);
    heartbeat = setTimeout(() => {
      checkVideo();
      beat();
    }, HEARTBEAT_MS);
  }

  const onVideoError = (layer: number) => {
    if (layer === active) checkVideo(); // a hidden tab is looked at when it comes back
  };

  // Tiết kiệm pin: dừng hẳn video, chỉ còn poster.
  $effect(() => {
    if (!settings.batterySaver) return;
    switchToken++;
    sceneState.loading = false;
    shownSrc = '';
    shownPoster = '';
    untrack(clearVeil);
    for (const v of videos) v?.pause();
  });

  // Hidden tab: stop decoding (and the heartbeat). Back: play again, or reload at once a video that failed meanwhile.
  $effect(() => {
    if (settings.batterySaver) return;
    const onVis = () => {
      const v = videos[active];
      if (!v) return;
      if (document.hidden) {
        clearTimeout(heartbeat);
        v.pause();
        return;
      }
      // The time it spent paused while hidden is not a stall: count from now.
      watch = rebaseWatch(watch, sample(v));
      watchedLayer = active;
      if (v.error) checkVideo();
      else void v.play().catch(() => undefined);
      beat();
    };
    document.addEventListener('visibilitychange', onVis);
    if (!document.hidden) beat();
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      clearTimeout(heartbeat);
    };
  });
</script>

<div class="stage" aria-hidden="true" style:--pos={objectPosition}>
  {#if current}
    <img class="layer poster" src={current.poster} alt="" fetchpriority="high" decoding="async" />
  {/if}
  {#each [0, 1] as i (i)}
    <video
      class="layer video"
      class:on={active === i && !settings.batterySaver}
      bind:this={videos[i]}
      onerror={() => onVideoError(i)}
      onplaying={(e) => notifyMediaPlaying(e.currentTarget.currentSrc)}
      muted
      loop
      playsinline
      preload="auto"
      disablepictureinpicture
      disableremoteplayback
    ></video>
  {/each}
  <div
    class="veil"
    class:rising={veil.rising}
    style:opacity={veil.opacity}
    style:--veil-top={veil.top}
    style:--veil-bottom={veil.bottom}
  ></div>
  <div class="vignette"></div>
</div>

<style>
  .stage {
    position: absolute;
    inset: 0;
    z-index: var(--z-scene);
    overflow: hidden;
    background: var(--c-bg);
  }
  .layer {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: var(--pos, 50% 50%);
  }
  .video {
    opacity: 0;
    transition: opacity var(--dur-crossfade) var(--ease-in-out);
    will-change: opacity;
  }
  .video.on {
    opacity: 1;
  }
  /* Tinted like the incoming picture: its sky at the top, its ground at the bottom (see show()). */
  .veil {
    position: absolute;
    inset: 0;
    pointer-events: none;
    opacity: 0;
    background: linear-gradient(
      to bottom,
      rgb(var(--veil-top)) 0%,
      rgb(var(--veil-top) / 0.85) 35%,
      rgb(var(--veil-bottom) / 0.6) 100%
    );
    transition: opacity var(--dur-veil-out) var(--ease-in-out);
    will-change: opacity;
  }
  .veil.rising {
    transition-duration: var(--dur-veil-in);
  }
  /* Làm tối nhẹ phần rìa để chữ và panel dễ đọc; gradient tĩnh, không tốn GPU. */
  .vignette {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: radial-gradient(120% 90% at 50% 45%, transparent 55%, rgb(8 6 14 / 0.45) 100%);
  }
</style>
