/**
 * Pomodoro transitions on top of the primitives in timerLogic.ts. Pure: `now` is always passed in.
 *
 * Rules (see docs/PLAN_FULL.md → F4):
 *  - focus / short / long phases; idle → running ⇄ paused;
 *  - only a COMPLETED focus phase records a session; skip and reset never do;
 *  - a long break comes after `longEvery` completed focus phases and resets the cycle;
 *  - the countdown is `endAt`-based: remaining time is recomputed from the clock, never counted down.
 */
import {
  idleState,
  isDue,
  nextAfterComplete,
  nextAfterSkip,
  pauseTimer,
  startTimer,
  type Phase,
  type TimerConfig,
  type TimerState,
} from './timerLogic';

/** What a completed focus phase leaves behind; the caller adds id / task / updatedAt. */
export interface SessionDraft {
  startedAt: number;
  endedAt: number;
  durationSec: number;
}

export interface Transition {
  state: TimerState;
  /** set when a focus phase completed */
  session: SessionDraft | null;
  /** the phase that just completed, or null */
  completed: Phase | null;
  /** how long ago the phase had ended when we noticed (0 for a live completion) */
  lateMs: number;
}

const NONE: Pick<Transition, 'session' | 'completed' | 'lateMs'> = {
  session: null,
  completed: null,
  lateMs: 0,
};

export function startPhase(s: TimerState, now: number): TimerState {
  return startTimer(s, now);
}

export function pausePhase(s: TimerState, now: number): TimerState {
  return pauseTimer(s, now);
}

/** Back to the full length of the current phase, idle. Never records a session. */
export function resetPhase(s: TimerState, cfg: TimerConfig): TimerState {
  return idleState(s.phase, s.cycle, cfg);
}

/** Skip to the next phase, idle. Never records a session (and does not count towards the long break). */
export function skipPhase(s: TimerState, cfg: TimerConfig): TimerState {
  const next = nextAfterSkip(s.phase, s.cycle, cfg.longEvery);
  return idleState(next.phase, next.cycle, cfg);
}

/** Pick a phase by hand (the phase tabs). Only while idle; the cycle count is kept. */
export function selectPhase(s: TimerState, phase: Phase, cfg: TimerConfig): TimerState {
  if (s.status !== 'idle') return s;
  return idleState(phase, s.cycle, cfg);
}

/**
 * The current phase finished. `startNextAt` starts the next phase running from that moment (auto-start), or null to
 * leave it idle. The session ends at the planned `endAt` (not at `now`), so a late wake-up does not stretch it.
 */
export function completePhase(
  s: TimerState,
  now: number,
  cfg: TimerConfig,
  startNextAt: number | null,
): Transition {
  const endedAt = s.endAt ?? now;
  const session: SessionDraft | null =
    s.phase === 'focus'
      ? {
          startedAt: Math.min(s.startedAt ?? endedAt - s.durationMs, endedAt),
          endedAt,
          durationSec: Math.max(1, Math.round(s.durationMs / 1000)),
        }
      : null;
  const next = nextAfterComplete(s.phase, s.cycle, cfg.longEvery);
  let state = idleState(next.phase, next.cycle, cfg);
  if (startNextAt !== null) state = startTimer(state, startNextAt);
  return { state, session, completed: s.phase, lateMs: Math.max(0, now - endedAt) };
}

/** A late wake-up (tab hidden, device asleep) beyond this is treated as "it ended while you were away". */
export const LATE_MS = 5_000;

/**
 * One clock tick: completes the phase when it is due. `autoStart` only applies to an on-time completion; after a long
 * absence the next phase is left idle.
 */
export function tick(s: TimerState, now: number, cfg: TimerConfig, autoStart: boolean): Transition {
  if (!isDue(s, now)) return { state: s, ...NONE };
  const late = Math.max(0, now - (s.endAt ?? now));
  return completePhase(s, now, cfg, autoStart && late <= LATE_MS ? now : null);
}

/**
 * Stored state read at start-up: a running phase whose time has passed is completed silently (and its session
 * recorded), everything else is kept as it was.
 */
export function recover(s: TimerState, now: number, cfg: TimerConfig): Transition {
  if (!isDue(s, now)) return { state: s, ...NONE };
  return completePhase(s, now, cfg, null);
}
