/** Focus sessions: the record, and the numbers derived from them (nothing is stored twice). Pure. */
import { dateKey } from './dates';
import type { SessionDraft } from './timerMachine';
import type { SessionRow, TaskSessionTotals } from './stats';

export interface SessionRec {
  id: string;
  /** the task selected when the phase completed, or null for a free session */
  taskId: string | null;
  startedAt: number;
  endedAt: number;
  durationSec: number;
  updatedAt: number;
  deletedAt: number | null;
}

export function buildSessionRec(
  draft: SessionDraft,
  taskId: string | null,
  now: number,
  id: string,
): SessionRec {
  return { id, taskId, ...draft, updatedAt: now, deletedAt: null };
}

export const liveSessions = (all: readonly SessionRec[]): SessionRec[] =>
  all.filter((s) => s.deletedAt == null);

export const toRows = (sessions: readonly SessionRec[]): SessionRow[] =>
  sessions.map((s) => ({ endedAt: s.endedAt, durationSec: s.durationSec, taskId: s.taskId }));

export const emptyTotals = (): TaskSessionTotals => ({
  todayCount: 0,
  todaySec: 0,
  totalCount: 0,
  totalSec: 0,
});

/** Session count and focus time per task, today and overall (sessions without a task are skipped). */
export function totalsByTask(
  sessions: readonly SessionRec[],
  todayKey: string,
): Record<string, TaskSessionTotals> {
  const out: Record<string, TaskSessionTotals> = {};
  for (const s of sessions) {
    if (s.deletedAt != null || !s.taskId) continue;
    const t = (out[s.taskId] ??= emptyTotals());
    t.totalCount += 1;
    t.totalSec += s.durationSec;
    if (dateKey(new Date(s.endedAt)) === todayKey) {
      t.todayCount += 1;
      t.todaySec += s.durationSec;
    }
  }
  return out;
}

/** Live sessions grouped by local day (newest day first, newest session first inside a day). */
export function groupByDay(sessions: readonly SessionRec[]): { day: string; sessions: SessionRec[] }[] {
  const days = new Map<string, SessionRec[]>();
  for (const s of liveSessions(sessions).sort((a, b) => b.endedAt - a.endedAt)) {
    const k = dateKey(new Date(s.endedAt));
    const list = days.get(k);
    if (list) list.push(s);
    else days.set(k, [s]);
  }
  return [...days.entries()].map(([day, list]) => ({ day, sessions: list }));
}
