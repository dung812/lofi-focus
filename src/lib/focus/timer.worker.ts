/**
 * Wake-up source for the focus timer. It never works out the remaining time: it only tells the page "look at the clock
 * now" (a tick every 250 ms while the page is visible, and one "due" message at the planned end). The page recomputes
 * everything from `endAt` and `Date.now()`. A worker is used because timers of a background tab are throttled by the
 * browser, while a dedicated worker's are not.
 */
export type WorkerIn = { type: 'run'; endAt: number; visible: boolean } | { type: 'stop' };
export type WorkerOut = { type: 'tick' } | { type: 'due' };

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<WorkerIn>) => void) | null;
  postMessage(msg: WorkerOut): void;
};

let tickTimer: ReturnType<typeof setInterval> | undefined;
let dueTimer: ReturnType<typeof setTimeout> | undefined;

function clear() {
  clearInterval(tickTimer);
  clearTimeout(dueTimer);
}

scope.onmessage = (e) => {
  clear();
  const m = e.data;
  if (m.type !== 'run') return;
  dueTimer = setTimeout(
    () => scope.postMessage({ type: 'due' }),
    Math.min(Math.max(0, m.endAt - Date.now()), 2 ** 31 - 1),
  );
  if (m.visible) tickTimer = setInterval(() => scope.postMessage({ type: 'tick' }), 250);
};
