import { ambiences, scenes, tracks, type VariantKey } from '$content';
import {
  MEDIA_CACHE,
  buildOfflinePlan,
  cachedPaths,
  offlineStatus,
  totalBytes,
  type OfflineFile,
} from '$core/offlinePlan';
import { viewport } from '../layout/viewport.svelte';
import { videoQuality } from '$core/videoQuality';

const CONCURRENCY = 2;
const HEAD_CONCURRENCY = 6;

export type OfflineState = 'idle' | 'downloading' | 'paused' | 'done';

const baseName = (url: string) => url.slice(url.lastIndexOf('/') + 1);

/**
 * The offline media pack: downloads every music / ambience / scene-video file the manifests list into the service
 * worker's media cache (`lofi-media-v1`). The page just `fetch`es each file in full; `public/sw-media.js` stores complete
 * 200 responses, so no new channel is needed. Resumable (cached files are skipped), failure tolerant (a failed file does
 * not stop the rest) and cancellable. Everything is `$state.raw`: the sets and maps are replaced, never mutated.
 */
class Offline {
  state = $state<OfflineState>('idle');
  plan = $state.raw<OfflineFile[]>([]);
  cached = $state.raw<ReadonlySet<string>>(new Set());
  sizes = $state.raw<ReadonlyMap<string, number>>(new Map());
  measuring = $state(false);
  /** bytes received in this run */
  receivedBytes = $state(0);
  filesDone = $state(0);
  /** the file being downloaded now */
  current = $state('');
  failed = $state.raw<string[]>([]);
  storage = $state.raw<{ usage: number; quota: number } | null>(null);
  /** false when no service worker controls the page (dev server): nothing could be stored */
  swReady = $state(false);

  status = $derived(offlineStatus(this.plan, this.cached));
  totalSize = $derived(totalBytes(this.plan, this.sizes));
  missingSize = $derived(totalBytes(this.status.missing, this.sizes));
  cachedSize = $derived(this.totalSize - this.missingSize);

  private abort: AbortController | null = null;

  /** Rebuilds the plan from the manifests, reads what is cached, measures the files and the storage estimate. */
  async refresh(): Promise<void> {
    // rain scenes only play when an ambient sound can make it rain (none in the public build)
    const canRain = ambiences().some((a) => a.drivesRain);
    this.plan = buildOfflinePlan(
      {
        musicSrcs: tracks().map((t) => t.src),
        ambienceSrcs: ambiences().map((a) => a.src),
        videos: scenes().flatMap((s) =>
          (Object.entries(s.variants) as [VariantKey, NonNullable<(typeof s.variants)[VariantKey]>][])
            .filter(([key]) => canRain || !key.startsWith('rain'))
            .map(([, v]) => ({ src1080: v.src1080, src720: v.src720, src2160: v.src2160 })),
        ),
      },
      videoQuality(viewport.layout, viewport.width, viewport.height, viewport.dpr),
    );
    this.swReady = typeof navigator !== 'undefined' && !!navigator.serviceWorker?.controller;
    await Promise.all([this.readCache(), this.measure(), this.readStorage()]);
    if (this.state === 'idle' && this.status.complete) this.state = 'done';
  }

  private async readCache(): Promise<void> {
    try {
      const cache = await caches.open(MEDIA_CACHE);
      this.cached = cachedPaths((await cache.keys()).map((r) => r.url));
    } catch {
      this.cached = new Set();
    }
  }

  private async readStorage(): Promise<void> {
    try {
      const e = await navigator.storage?.estimate?.();
      this.storage = e && e.quota ? { usage: e.usage ?? 0, quota: e.quota } : null;
    } catch {
      this.storage = null;
    }
  }

  /** Sizes by `HEAD` (cheap); a file whose size is unknown simply counts as 0 in the totals. */
  private async measure(): Promise<void> {
    const todo = this.plan.filter((f) => !this.sizes.has(f.url));
    if (todo.length === 0) return;
    this.measuring = true;
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- a local copy that is assigned back whole
    const sizes = new Map(this.sizes);
    let next = 0;
    const worker = async () => {
      while (next < todo.length) {
        const f = todo[next++]!;
        try {
          const res = await fetch(f.url, { method: 'HEAD' });
          const len = Number(res.headers.get('content-length'));
          if (res.ok && Number.isFinite(len) && len > 0) sizes.set(f.url, len);
        } catch {
          /* unknown size */
        }
      }
    };
    await Promise.all(Array.from({ length: HEAD_CONCURRENCY }, worker));
    this.sizes = sizes;
    this.measuring = false;
  }

  async start(): Promise<void> {
    if (this.state === 'downloading') return;
    await this.readCache();
    const todo = this.status.missing;
    if (todo.length === 0) {
      this.state = 'done';
      return;
    }
    this.abort = new AbortController();
    const { signal } = this.abort;
    this.state = 'downloading';
    this.failed = [];
    this.receivedBytes = 0;
    this.filesDone = 0;

    let next = 0;
    const failed: string[] = [];
    const worker = async () => {
      while (!signal.aborted && next < todo.length) {
        const f = todo[next++]!;
        this.current = baseName(f.url);
        try {
          const res = await fetch(f.url, { signal });
          if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
          const reader = res.body.getReader();
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            this.receivedBytes += value.length;
          }
          this.filesDone++;
        } catch (err) {
          if (signal.aborted) return;
          console.warn('[offline] could not download', f.url, err);
          failed.push(baseName(f.url));
        }
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));

    this.current = '';
    if (signal.aborted) {
      this.state = 'paused';
    } else {
      await new Promise((r) => setTimeout(r, 300)); // the service worker finishes its cache writes
      this.state = 'done';
    }
    this.failed = failed;
    await Promise.all([this.readCache(), this.readStorage()]);
    if (this.state === 'done' && !this.status.complete) this.state = failed.length > 0 ? 'idle' : 'paused';
  }

  /** Stops after the files in flight; what is already cached is kept, "start" continues from there. */
  pause(): void {
    this.abort?.abort();
  }

  /** Removes the whole media cache (it fills again on use). */
  async deleteAll(): Promise<void> {
    this.pause();
    try {
      await caches.delete(MEDIA_CACHE);
    } catch {
      /* ignore */
    }
    this.state = 'idle';
    this.failed = [];
    await Promise.all([this.readCache(), this.readStorage()]);
  }
}

export const offline = new Offline();
