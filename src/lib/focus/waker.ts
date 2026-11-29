import type { WorkerIn, WorkerOut } from './timer.worker';

export interface Waker {
  /** Wake `onWake` every 250 ms while visible and once at `endAt`. Replaces any previous schedule. */
  run(endAt: number, visible: boolean): void;
  stop(): void;
}

/**
 * Creates the wake-up source: a Web Worker when available, otherwise plain timers on the page (same behaviour, only
 * subject to background throttling). Either way the page re-reads the clock on every wake-up.
 */
export function createWaker(onWake: () => void): Waker {
  try {
    const worker = new Worker(new URL('./timer.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<WorkerOut>) => {
      if (e.data.type === 'tick' || e.data.type === 'due') onWake();
    };
    worker.onerror = () => undefined;
    return {
      run: (endAt, visible) => worker.postMessage({ type: 'run', endAt, visible } satisfies WorkerIn),
      stop: () => worker.postMessage({ type: 'stop' } satisfies WorkerIn),
    };
  } catch {
    let tickTimer: ReturnType<typeof setInterval> | undefined;
    let dueTimer: ReturnType<typeof setTimeout> | undefined;
    const clear = () => {
      clearInterval(tickTimer);
      clearTimeout(dueTimer);
    };
    return {
      run(endAt, visible) {
        clear();
        dueTimer = setTimeout(onWake, Math.min(Math.max(0, endAt - Date.now()), 2 ** 31 - 1));
        if (visible) tickTimer = setInterval(onWake, 250);
      },
      stop: clear,
    };
  }
}
