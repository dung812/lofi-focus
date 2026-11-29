import { dateKey } from '$core/dates';

/**
 * The current local day key ('YYYY-MM-DD') as reactive state. It flips at midnight (timeout to the next midnight) and
 * is re-read when the tab becomes visible again, so "daily" tasks reset on their own without a reload.
 */
class Today {
  key = $state(dateKey());
  private timer: ReturnType<typeof setTimeout> | undefined;
  private started = false;

  start(): void {
    if (this.started || typeof document === 'undefined') return;
    this.started = true;
    document.addEventListener('visibilitychange', () => !document.hidden && this.refresh());
    this.schedule();
  }

  refresh(): void {
    const k = dateKey();
    if (k !== this.key) this.key = k;
    this.schedule();
  }

  private schedule(): void {
    clearTimeout(this.timer);
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1).getTime();
    this.timer = setTimeout(() => this.refresh(), Math.min(next - now.getTime(), 2 ** 31 - 1));
  }
}

export const today = new Today();
