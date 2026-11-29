export type Phase = 'focus' | 'short' | 'long';
export type TimerStatus = 'idle' | 'running' | 'paused';

export interface TimerConfig {
  focusMin: number;
  shortMin: number;
  longMin: number;
  longEvery: number;
}

export interface TimerState {
  phase: Phase;
  status: TimerStatus;
  /** độ dài đầy đủ của phiên hiện tại (ms) */
  durationMs: number;
  /** thời gian còn lại khi idle/paused (ms) */
  remainingMs: number;
  /** mốc kết thúc (epoch ms) khi đang chạy */
  endAt: number | null;
  /** lúc bắt đầu phiên (dùng ghi lịch sử) */
  startedAt: number | null;
  /** số phiên tập trung đã xong trong chu kỳ hiện tại */
  cycle: number;
}

export function phaseMs(phase: Phase, cfg: TimerConfig): number {
  const min = phase === 'focus' ? cfg.focusMin : phase === 'short' ? cfg.shortMin : cfg.longMin;
  return Math.max(1, Math.round(min)) * 60_000;
}

export function idleState(phase: Phase, cycle: number, cfg: TimerConfig): TimerState {
  const d = phaseMs(phase, cfg);
  return {
    phase,
    status: 'idle',
    durationMs: d,
    remainingMs: d,
    endAt: null,
    startedAt: null,
    cycle,
  };
}

export function startTimer(s: TimerState, now: number): TimerState {
  if (s.status === 'running') return s;
  return {
    ...s,
    status: 'running',
    endAt: now + s.remainingMs,
    startedAt: s.startedAt ?? now,
  };
}

export function pauseTimer(s: TimerState, now: number): TimerState {
  if (s.status !== 'running' || s.endAt == null) return s;
  return {
    ...s,
    status: 'paused',
    remainingMs: Math.max(0, s.endAt - now),
    endAt: null,
  };
}

export function isDue(s: TimerState, now: number, slackMs = 0): boolean {
  return s.status === 'running' && s.endAt != null && now >= s.endAt - slackMs;
}

export function remainingAt(s: TimerState, now: number): number {
  if (s.status === 'running' && s.endAt != null) return Math.max(0, s.endAt - now);
  return s.remainingMs;
}

/** Phiên kế tiếp khi phiên hiện tại HOÀN THÀNH. */
export function nextAfterComplete(
  phase: Phase,
  cycle: number,
  longEvery: number,
): { phase: Phase; cycle: number } {
  if (phase === 'focus') {
    const c = cycle + 1;
    return { phase: c >= longEvery ? 'long' : 'short', cycle: c };
  }
  if (phase === 'short') return { phase: 'focus', cycle };
  return { phase: 'focus', cycle: 0 };
}

/** Phiên kế tiếp khi BỎ QUA phiên hiện tại (không tính là hoàn thành). */
export function nextAfterSkip(
  phase: Phase,
  cycle: number,
  longEvery: number,
): { phase: Phase; cycle: number } {
  if (phase === 'focus') return { phase: 'short', cycle };
  return nextAfterComplete(phase, cycle, longEvery);
}

/** Khi đổi cài đặt lúc đang idle (chưa chạy) thì cập nhật độ dài theo cấu hình mới. */
export function applyConfigWhenIdle(s: TimerState, cfg: TimerConfig): TimerState {
  if (s.status !== 'idle') return s;
  return idleState(s.phase, s.cycle, cfg);
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Kiểm tra dữ liệu đọc từ DB; trả về null nếu hỏng. */
export function parseStoredState(raw: unknown): TimerState | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const phase = r.phase;
  const status = r.status;
  if (phase !== 'focus' && phase !== 'short' && phase !== 'long') return null;
  if (status !== 'idle' && status !== 'running' && status !== 'paused') return null;
  if (!isNum(r.durationMs) || !isNum(r.remainingMs) || !isNum(r.cycle)) return null;
  const endAt = isNum(r.endAt) ? r.endAt : null;
  if (status === 'running' && endAt == null) return null;
  return {
    phase,
    status,
    durationMs: r.durationMs,
    remainingMs: r.remainingMs,
    endAt,
    startedAt: isNum(r.startedAt) ? r.startedAt : null,
    cycle: Math.max(0, Math.floor(r.cycle)),
  };
}
