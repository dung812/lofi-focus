import { settings } from '../data/settings.svelte';

/**
 * Screen Wake Lock, driven by the `keepAwake` setting. The browser drops the lock whenever the page is hidden, so it is
 * requested again when the page becomes visible. Failures (battery saver on the OS, no permission) are silent.
 */
class WakeLockState {
  readonly supported = typeof navigator !== 'undefined' && 'wakeLock' in navigator;
  /** True while a lock is actually held. */
  held = $state(false);
  private sentinel: WakeLockSentinel | null = null;
  private started = false;

  start(): void {
    if (this.started || !this.supported) return;
    this.started = true;
    $effect.root(() => {
      $effect(() => {
        if (settings.keepAwake) void this.acquire();
        else void this.release();
      });
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && settings.keepAwake) void this.acquire();
    });
  }

  private async acquire(): Promise<void> {
    if (this.sentinel || document.hidden) return;
    try {
      const sentinel = await navigator.wakeLock.request('screen');
      if (!settings.keepAwake) {
        await sentinel.release();
        return;
      }
      this.sentinel = sentinel;
      this.held = true;
      sentinel.addEventListener('release', () => {
        if (this.sentinel === sentinel) {
          this.sentinel = null;
          this.held = false;
        }
      });
    } catch {
      /* denied or not allowed right now */
    }
  }

  private async release(): Promise<void> {
    const s = this.sentinel;
    this.sentinel = null;
    this.held = false;
    try {
      await s?.release();
    } catch {
      /* already released */
    }
  }
}

export const wakeLock = new WakeLockState();
