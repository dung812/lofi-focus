<script lang="ts">
  import { untrack } from 'svelte';
  import { sceneState } from './scene.svelte';
  import { settings } from '../data/settings.svelte';
  import { viewport } from '../layout/viewport.svelte';
  import { cssMs } from '../ui/css';
  import type { VideoVariant } from '$content';
  import { videoQuality, videoSrc } from '$core/videoQuality';
  import { cssRgb, toneOf, veilPeak, type Tone } from '$core/sceneTransition';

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
  const LOAD_TIMEOUT_MS = 20_000;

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

  /** Resolves when the first frame is decoded; rejects on a load error or timeout (offline, missing file). */
  function load(video: HTMLVideoElement, src: string): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const done = (err?: Error) => {
        clearTimeout(timer);
        video.removeEventListener('loadeddata', ok);
        video.removeEventListener('error', bad);
        if (err) reject(err);
        else resolve();
      };
      const ok = () => done();
      const bad = () => done(new Error('video load failed'));
      const timer = setTimeout(() => done(new Error('video load timed out')), LOAD_TIMEOUT_MS);
      video.addEventListener('loadeddata', ok, { once: true });
      video.addEventListener('error', bad, { once: true });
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

  async function show(src: string, poster: string) {
    // Every request invalidates older in-flight ones, including a request for what is already shown
    // (rain on → off → on again quickly must not end up on a stale target).
    const token = ++switchToken;
    if (src === shownSrc) {
      settle();
      clearVeil();
      return;
    }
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
      await Promise.all([load(incoming, src), veilUp]);
      if (token !== switchToken) return; // a newer request took over
      await incoming.play().catch(() => undefined);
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
  }

  $effect(() => {
    const v = current;
    if (!v || settings.batterySaver) return;
    const src = srcFor(v);
    const poster = v.poster;
    untrack(() => void show(src, poster));
  });

  // Tiết kiệm pin: dừng hẳn video, chỉ còn poster.
  $effect(() => {
    if (!settings.batterySaver) return;
    switchToken++;
    shownSrc = '';
    shownPoster = '';
    untrack(clearVeil);
    for (const v of videos) v?.pause();
  });

  // Tab ẩn thì dừng giải mã; quay lại thì chạy tiếp.
  $effect(() => {
    const onVis = () => {
      const v = videos[active];
      if (!v || settings.batterySaver) return;
      if (document.hidden) v.pause();
      else void v.play().catch(() => undefined);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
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
