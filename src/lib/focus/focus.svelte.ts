import { untrack } from 'svelte';
import { formatMinutes, formatMmSs } from '$core/dates';
import { planCues } from '$core/endCues';
import { toTimerConfig } from '$core/pomodoroSettings';
import {
  applyConfigWhenIdle,
  idleState,
  parseStoredState,
  phaseMs,
  remainingAt,
  type Phase,
  type TimerState,
} from '$core/timerLogic';
import {
  LATE_MS,
  pausePhase,
  recover,
  resetPhase,
  selectPhase,
  skipPhase,
  startPhase,
  tick,
  type Transition,
} from '$core/timerMachine';
import { audio } from '../audio/audio.svelte';
import { data } from '../data/data.svelte';
import { settings } from '../data/settings.svelte';
import { readJsonObject, writeStorage } from '../data/storage';
import { t } from '../i18n/index.svelte';
import { cssMs } from '../ui/css';
import { showNotification, vibrate } from './cues';
import { createWaker, type Waker } from './waker';

const ACTIVE_KEY = 'lofi.active';
const ACTIVE_VERSION = 1;
/** Immersive mode: the UI fades out this long after the last input while a focus phase runs. */
export const IMMERSIVE_MS = 5_000;

/**
 * The pomodoro timer as reactive state. All decisions live in the pure `core/timerMachine`; this class only connects
 * them to the clock (via a Worker wake-up), storage (`lofi.active`, IndexedDB sessions), the audio facade and the cues.
 * The countdown is never counted: `remainingMs` is recomputed from `endAt` and the current time on every wake-up.
 */
class FocusState {
  timer = $state<TimerState>(idleState('focus', 0, toTimerConfig(settings.pomodoro)));
  taskId = $state<string | null>(null);
  /** the last time the page looked at the clock (drives the display) */
  now = $state(Date.now());
  /** "the phase ended N minutes ago", shown once after reopening */
  notice = $state<{ minutes: number } | null>(null);
  /** the end-of-phase overlay */
  overlay = $state<{ completed: Phase; next: Phase } | null>(null);
  /** bumped each time a phase ends on screen: drives the flash / pulse animation (the "something moves" cue) */
  pulse = $state(0);
  /** the UI is faded out (focus running, no input for a while) */
  immersive = $state(false);
  flipOpen = $state(false);

  cfg = $derived(toTimerConfig(settings.pomodoro));
  remainingMs = $derived(remainingAt(this.timer, this.now));
  running = $derived(this.timer.status === 'running');
  /** running or paused: a phase is in progress */
  engaged = $derived(this.timer.status !== 'idle');
  /** the selected task, or null when none is selected or it is no longer live */
  task = $derived(data.task(this.taskId));
  display = $derived(formatMmSs(this.remainingMs));
  /** 0 → 1 */
  progress = $derived(
    this.timer.durationMs > 0 ? Math.min(1, Math.max(0, 1 - this.remainingMs / this.timer.durationMs)) : 0,
  );

  private waker: Waker | null = null;
  private inited = false;
  private lastInput = 0;
  private immTimer: ReturnType<typeof setTimeout> | undefined;
  private immArmed = false;
  private enteredFullscreen = false;

  /* ---------------------------------------------------------------- lifecycle */

  /** Restores a saved phase (completing it silently if it ended while the app was closed) and starts listening. */
  init(): void {
    if (this.inited || typeof window === 'undefined') return;
    this.inited = true;

    const raw = readJsonObject(ACTIVE_KEY);
    const stored = raw?.v === ACTIVE_VERSION ? parseStoredState(raw) : null;
    if (stored) {
      this.timer = stored;
      this.taskId = typeof raw?.taskId === 'string' ? raw.taskId : null;
    }
    this.timer = applyConfigWhenIdle(this.timer, this.cfg);
    this.now = Date.now();

    void data.load().then(() => data.autoArchive(settings.pomodoro.autoArchiveDays));

    const r = recover(this.timer, this.now, this.cfg);
    if (r.completed) {
      this.timer = r.state;
      if (r.session) data.recordSession(r.session, this.taskId);
      this.notice = { minutes: Math.max(1, Math.round(r.lateMs / 60_000)) };
      this.save();
    }

    this.waker = createWaker(() => this.wake());
    this.syncWaker();

    document.addEventListener('visibilitychange', () => {
      this.wake();
      this.syncWaker();
    });
    for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel'] as const)
      window.addEventListener(type, () => this.touch(), { passive: true });
    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement) this.enteredFullscreen = false;
    });

    $effect.root(() => {
      // changed durations apply at once while idle
      $effect(() => {
        const cfg = this.cfg;
        untrack(() => {
          if (this.timer.status === 'idle' && this.timer.durationMs !== phaseMs(this.timer.phase, cfg)) {
            this.timer = applyConfigWhenIdle(this.timer, cfg);
            this.save();
          }
        });
      });
      $effect(() => {
        document.documentElement.dataset.immersive = String(this.immersive && this.running);
      });
      $effect(() => {
        void settings.autoImmersive;
        void this.running;
        untrack(() => this.arm());
      });
      $effect(() => {
        document.title = this.running
          ? `${this.display} · ${t(`focus.phase.${this.timer.phase}`)}`
          : t('app.name');
      });
    });
  }

  /* ---------------------------------------------------------------- commands */

  start(): void {
    this.overlay = null;
    this.notice = null;
    const now = Date.now();
    this.now = now;
    this.timer = startPhase(this.timer, now);
    this.after();
    if (this.timer.phase === 'focus' && settings.pomodoro.autoMusic && !audio.playing) audio.play();
  }

  pause(): void {
    this.now = Date.now();
    this.timer = pausePhase(this.timer, this.now);
    this.after();
  }

  toggle(): void {
    if (this.running) this.pause();
    else this.start();
  }

  reset(): void {
    this.timer = resetPhase(this.timer, this.cfg);
    this.after();
  }

  skip(): void {
    this.timer = skipPhase(this.timer, this.cfg);
    this.overlay = null;
    this.after();
  }

  setPhase(phase: Phase): void {
    this.timer = selectPhase(this.timer, phase, this.cfg);
    this.after();
  }

  /** The task the next completed focus phase is recorded against; can be changed mid-phase. */
  setTask(id: string | null): void {
    this.taskId = id;
    this.save();
  }

  dismissOverlay(): void {
    this.overlay = null;
  }

  dismissNotice(): void {
    this.notice = null;
  }

  async openFlip(): Promise<void> {
    this.flipOpen = true;
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
        this.enteredFullscreen = true;
      }
    } catch {
      /* the overlay still works without real fullscreen */
    }
  }

  async closeFlip(): Promise<void> {
    this.flipOpen = false;
    try {
      if (this.enteredFullscreen && document.fullscreenElement) await document.exitFullscreen();
    } catch {
      /* ignore */
    }
    this.enteredFullscreen = false;
  }

  /* ---------------------------------------------------------------- clock */

  /** Called by the worker (every 250 ms while visible, and at the planned end) and on visibility changes. */
  private wake(): void {
    const now = Date.now();
    this.now = now;
    const tr = tick(this.timer, now, this.cfg, settings.pomodoro.autoStart);
    if (tr.completed) this.complete(tr);
  }

  private complete(tr: Transition): void {
    this.timer = tr.state;
    if (tr.session) data.recordSession(tr.session, data.task(this.taskId) ? this.taskId : null);
    this.after();
    if (tr.lateMs > LATE_MS) {
      this.notice = { minutes: Math.max(1, Math.round(tr.lateMs / 60_000)) };
      return;
    }
    this.cues(tr.completed!, tr.state.phase);
  }

  private cues(completed: Phase, next: Phase): void {
    const p = settings.pomodoro;
    const plan = planCues({
      chime: p.chime,
      vibration: p.vibration,
      notify: p.notify,
      overlay: p.overlay,
      hidden: document.hidden,
      focused: document.hasFocus(),
      motion: cssMs('--dur-slow') > 0, // 0 with reduced motion / Battery saver
    });
    if (plan.chime) audio.chime();
    if (plan.vibrate) vibrate();
    if (plan.pulse) this.pulse++;
    if (plan.notify) {
      const nextMin = Math.round(phaseMs(next, this.cfg) / 60_000);
      void showNotification(
        t(completed === 'focus' ? 'focus.notify.focusDone' : 'focus.notify.breakDone'),
        t('focus.notify.next', { phase: t(`focus.phase.${next}`), duration: formatMinutes(nextMin, t) }),
      );
    }
    if (plan.overlay) this.overlay = { completed, next };
  }

  /* ---------------------------------------------------------------- plumbing */

  /** After every state change: save, re-arm the wake-up, refresh the display. */
  private after(): void {
    this.save();
    this.syncWaker();
    this.now = Date.now();
  }

  private save(): void {
    writeStorage(
      ACTIVE_KEY,
      JSON.stringify({ v: ACTIVE_VERSION, ...$state.snapshot(this.timer), taskId: this.taskId }),
    );
  }

  private syncWaker(): void {
    if (this.timer.status === 'running' && this.timer.endAt !== null)
      this.waker?.run(this.timer.endAt, !document.hidden);
    else this.waker?.stop();
  }

  /* ---------------------------------------------------------------- immersive mode */

  private touch(): void {
    this.lastInput = performance.now();
    if (this.immersive) {
      this.immersive = false;
      this.arm();
    } else if (!this.immArmed) this.arm();
  }

  private arm(): void {
    clearTimeout(this.immTimer);
    this.immArmed = false;
    if (!this.running || !settings.autoImmersive) {
      this.immersive = false;
      return;
    }
    this.immArmed = true;
    const wait = Math.max(50, IMMERSIVE_MS - (performance.now() - this.lastInput));
    this.immTimer = setTimeout(() => {
      this.immArmed = false;
      if (!this.running || !settings.autoImmersive) return;
      if (performance.now() - this.lastInput >= IMMERSIVE_MS - 50) this.immersive = true;
      else this.arm();
    }, wait);
  }
}

export const focus = new FocusState();
