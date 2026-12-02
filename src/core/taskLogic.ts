import { dateKey, isScheduledOn, parseDateKey } from './dates';

export type TaskKind = 'daily' | 'seasonal';
export type TaskStatus = 'backlog' | 'todo' | 'doing' | 'done';
export type ListView = 'today' | 'daily' | 'seasonal' | 'backlog';
/** 'manual' = the order the person dragged the tasks into (see core/taskOrder.ts). */
export type SortMode = 'manual' | 'priority' | 'due' | 'newest' | 'title';

export interface Task {
  id: string;
  title: string;
  note: string;
  kind: TaskKind;
  /** 0 thấp, 1 vừa, 2 cao */
  priority: number;
  /** chỉ dùng cho daily; bit0=T2 ... bit6=CN */
  weekdays: number;
  /** chỉ dùng cho seasonal */
  status: TaskStatus;
  dueDate: string | null;
  estimateMin: number | null;
  completedAt: number | null;
  archivedAt: number | null;
  createdAt: number;
  updatedAt: number;
  /**
   * Manual position key (drag to reorder). Absent / null = `createdAt`, so new tasks land at the end without a write.
   * Optional so Cà Chua files and records written before the field existed stay valid.
   */
  order?: number | null;
}

export interface TaskSection {
  key: string;
  /** key i18n của tiêu đề nhóm; không có thì không hiện tiêu đề */
  titleKey?: string;
  data: Task[];
}

/** key i18n của tên trạng thái: 'status.backlog' | 'status.todo' | 'status.doing' | 'status.done' */
export const statusKey = (s: TaskStatus) => `status.${s}`;

export function sortTasks(tasks: Task[], mode: SortMode): Task[] {
  const arr = [...tasks];
  if (mode === 'manual') {
    arr.sort((a, b) => (a.order ?? a.createdAt) - (b.order ?? b.createdAt) || a.createdAt - b.createdAt);
  } else if (mode === 'priority') {
    arr.sort((a, b) => b.priority - a.priority || a.createdAt - b.createdAt);
  } else if (mode === 'due') {
    // nearest deadline first; tasks without a deadline last (by priority)
    arr.sort((a, b) => {
      if (a.dueDate !== b.dueDate) {
        if (a.dueDate == null) return 1;
        if (b.dueDate == null) return -1;
        return a.dueDate < b.dueDate ? -1 : 1;
      }
      return b.priority - a.priority || a.createdAt - b.createdAt;
    });
  } else if (mode === 'newest') {
    arr.sort((a, b) => b.createdAt - a.createdAt);
  } else {
    arr.sort((a, b) => a.title.localeCompare(b.title, 'vi'));
  }
  return arr;
}

export function isDoneToday(t: Task, checks: Record<string, true>): boolean {
  return t.kind === 'daily' ? !!checks[t.id] : t.status === 'done';
}

/** Đưa việc đã xong xuống cuối, giữ nguyên thứ tự tương đối. */
function doneLast(tasks: Task[], checks: Record<string, true>): Task[] {
  const open = tasks.filter((t) => !isDoneToday(t, checks));
  const done = tasks.filter((t) => isDoneToday(t, checks));
  return [...open, ...done];
}

export function buildSections(
  view: ListView,
  tasks: Task[],
  checks: Record<string, true>,
  todayKey: string,
  sort: SortMode,
): TaskSection[] {
  const today = parseDateKey(todayKey);
  const daily = tasks.filter((t) => t.kind === 'daily');
  const seasonal = tasks.filter((t) => t.kind === 'seasonal');

  if (view === 'today') {
    const dailyToday = doneLast(
      sortTasks(
        daily.filter((t) => isScheduledOn(t.weekdays, today)),
        sort,
      ),
      checks,
    );
    const seasonalToday = doneLast(
      sortTasks(
        seasonal.filter(
          (t) =>
            t.status === 'doing' ||
            (t.status === 'done' && t.completedAt != null && dateKey(new Date(t.completedAt)) === todayKey) ||
            ((t.status === 'todo' || t.status === 'backlog') && t.dueDate != null && t.dueDate <= todayKey),
        ),
        sort,
      ),
      checks,
    );
    return [
      { key: 'daily', titleKey: 'section.daily', data: dailyToday },
      { key: 'seasonal', titleKey: 'section.seasonalActive', data: seasonalToday },
    ].filter((s) => s.data.length > 0);
  }

  if (view === 'daily') {
    return [{ key: 'all', data: sortTasks(daily, sort) }];
  }

  if (view === 'backlog') {
    return [
      {
        key: 'all',
        data: sortTasks(
          seasonal.filter((t) => t.status === 'backlog'),
          sort,
        ),
      },
    ];
  }

  // seasonal: gom theo trạng thái
  const groups: { key: TaskStatus; titleKey: string }[] = [
    { key: 'doing', titleKey: statusKey('doing') },
    { key: 'todo', titleKey: statusKey('todo') },
    { key: 'done', titleKey: statusKey('done') },
  ];
  return groups
    .map((g) => ({
      key: g.key,
      titleKey: g.titleKey,
      data: sortTasks(
        seasonal.filter((t) => t.status === g.key),
        sort,
      ),
    }))
    .filter((s) => s.data.length > 0);
}

/** Tiến độ "Hôm nay": [số đã xong, tổng] của các việc daily hôm nay + thời vụ đang làm. */
export function todayProgress(sections: TaskSection[], checks: Record<string, true>): [number, number] {
  let done = 0;
  let total = 0;
  for (const s of sections) {
    for (const t of s.data) {
      total += 1;
      if (isDoneToday(t, checks)) done += 1;
    }
  }
  return [done, total];
}
