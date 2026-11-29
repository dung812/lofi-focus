/** Pomodoro settings: defaults, ranges, validation. Pure; stored inside `lofi.settings` (see settingsStorage.ts). */
import type { TimerConfig } from './timerLogic';

export interface PomodoroSettings {
  focusMin: number;
  shortMin: number;
  longMin: number;
  /** a long break after this many focus sessions */
  longEvery: number;
  /** start the next phase automatically when one ends */
  autoStart: boolean;
  /** start the music when a focus phase starts and nothing is playing */
  autoMusic: boolean;
  chime: boolean;
  vibration: boolean;
  /** show the "phase finished" overlay */
  overlay: boolean;
  /** system notification at the end of a phase (needs permission) */
  notify: boolean;
  /** archive finished seasonal tasks after N days (0 = off) */
  autoArchiveDays: number;
}

export const POMODORO_RANGES = {
  focusMin: { min: 1, max: 180 },
  shortMin: { min: 1, max: 60 },
  longMin: { min: 1, max: 90 },
  longEvery: { min: 2, max: 10 },
} as const;

export const DEFAULT_POMODORO: PomodoroSettings = {
  focusMin: 25,
  shortMin: 5,
  longMin: 15,
  longEvery: 4,
  autoStart: false,
  autoMusic: true,
  chime: true,
  vibration: true,
  overlay: true,
  notify: false,
  autoArchiveDays: 0,
};

export const AUTO_ARCHIVE_DAYS = [0, 1, 3, 7, 14, 30] as const;

type NumKey = keyof typeof POMODORO_RANGES;

export function clampMinutes(key: NumKey, value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const { min, max } = POMODORO_RANGES[key];
  return Math.min(max, Math.max(min, Math.round(value)));
}

/** Reads untrusted data: each bad field falls back to its default, the rest is kept. */
export function normalizePomodoro(raw: unknown): PomodoroSettings {
  const o = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const d = DEFAULT_POMODORO;
  const bool = (v: unknown, dflt: boolean) => (typeof v === 'boolean' ? v : dflt);
  const archive = typeof o.autoArchiveDays === 'number' ? o.autoArchiveDays : NaN;
  return {
    focusMin: clampMinutes('focusMin', o.focusMin, d.focusMin),
    shortMin: clampMinutes('shortMin', o.shortMin, d.shortMin),
    longMin: clampMinutes('longMin', o.longMin, d.longMin),
    longEvery: clampMinutes('longEvery', o.longEvery, d.longEvery),
    autoStart: bool(o.autoStart, d.autoStart),
    autoMusic: bool(o.autoMusic, d.autoMusic),
    chime: bool(o.chime, d.chime),
    vibration: bool(o.vibration, d.vibration),
    overlay: bool(o.overlay, d.overlay),
    notify: bool(o.notify, d.notify),
    autoArchiveDays: (AUTO_ARCHIVE_DAYS as readonly number[]).includes(archive) ? archive : d.autoArchiveDays,
  };
}

export function toTimerConfig(p: PomodoroSettings): TimerConfig {
  return { focusMin: p.focusMin, shortMin: p.shortMin, longMin: p.longMin, longEvery: p.longEvery };
}
