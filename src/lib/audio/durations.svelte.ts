import type { TrackDef } from '$content';

const TIMEOUT_MS = 15_000;
const CONCURRENCY = 2;

/** Reads the length of an audio file from its metadata (no playback, no decoding). Null on error or timeout. */
export function measureDuration(src: string): Promise<number | null> {
  return new Promise((resolve) => {
    const el = document.createElement('audio');
    el.preload = 'metadata';
    const timer = setTimeout(() => done(null), TIMEOUT_MS);
    function done(value: number | null) {
      clearTimeout(timer);
      el.removeAttribute('src');
      el.load(); // release the connection
      resolve(value);
    }
    el.addEventListener(
      'loadedmetadata',
      () => done(Number.isFinite(el.duration) && el.duration > 0 ? el.duration : null),
      { once: true },
    );
    el.addEventListener('error', () => done(null), { once: true });
    el.src = src;
  });
}

/**
 * Track lengths. The manifest value (`durationSec`) wins when present; otherwise the length is measured from the file the
 * first time it is needed (when the track list opens) and kept in memory, so a new mp3 needs no number typed by hand.
 */
class Durations {
  private measured = $state<Record<string, number>>({});
  private requested = new Set<string>();
  private queue: TrackDef[] = [];
  private running = 0;

  /** Seconds, or undefined while still being measured (or if the file cannot be read). */
  of(track: TrackDef): number | undefined {
    return track.durationSec ?? this.measured[track.id];
  }

  /** Starts measuring the tracks that have no manifest duration yet. Safe to call repeatedly. */
  ensure(list: readonly TrackDef[]): void {
    for (const tr of list) {
      if (tr.durationSec !== undefined || this.requested.has(tr.id)) continue;
      this.requested.add(tr.id);
      this.queue.push(tr);
    }
    this.pump();
  }

  private pump(): void {
    while (this.running < CONCURRENCY && this.queue.length > 0) {
      const tr = this.queue.shift()!;
      this.running++;
      void measureDuration(tr.src)
        .then((sec) => {
          if (sec !== null) this.measured[tr.id] = sec;
        })
        .finally(() => {
          this.running--;
          this.pump();
        });
    }
  }
}

export const durations = new Durations();
