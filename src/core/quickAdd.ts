/**
 * Quick-add syntax: one line of text becomes a task with its details.
 *
 *   Ôn tiếng Anh #học !cao @mai ~30
 *
 *   #tag          a tag (created when missing; `_` stands for a space: #tieng_anh)
 *   !cao !vừa !thấp (also !high !medium !low, !3 !2 !1, !! = high)   priority
 *   @hôm-nay @mai @mốt @cuối-tuần @tuần-sau @t2…@t7 @cn @+3 @25/12    deadline (English words work too)
 *   *hằng-ngày *backlog *cần-làm *đang-làm (also *daily *todo *doing)   kind / column
 *   ~30 ~45p ~1h ~1h30                                                 estimate in minutes
 *
 * Tokens are only recognised as whole words and matching ignores accents and case, so "@ngay-mai" and "@NGAYMAI" work.
 * Anything not recognised stays in the title. Pure: the UI shows `tokens` as chips while typing.
 */
import { ESTIMATE_MAX } from './taskOps';
import { addDays, isValidDateKey } from './dueLogic';
import { parseDateKey, weekdayIndex } from './dates';
import type { TaskKind, TaskStatus } from './taskLogic';
import { cleanText, foldVi } from './text';

export type QuickToken =
  | { type: 'tag'; value: string }
  | { type: 'priority'; value: number }
  | { type: 'due'; value: string }
  | { type: 'kind'; value: TaskKind }
  | { type: 'status'; value: TaskStatus }
  | { type: 'estimate'; value: number };

export interface QuickAdd {
  title: string;
  tags: string[];
  priority: number | null;
  dueDate: string | null;
  kind: TaskKind | null;
  status: TaskStatus | null;
  estimateMin: number | null;
  /** what was recognised, in the order typed (for the preview chips) */
  tokens: QuickToken[];
}

/** accent- and case-insensitive, without the separators people put inside words ("cuối-tuần", "hom_nay") */
const norm = (s: string) => foldVi(s).replace(/[-_.]/g, '');

const PRIORITY: Record<string, number> = {
  cao: 2,
  high: 2,
  h: 2,
  '3': 2,
  vua: 1,
  medium: 1,
  med: 1,
  m: 1,
  '2': 1,
  thap: 0,
  low: 0,
  l: 0,
  '1': 0,
};

const STATUS: Record<string, TaskStatus> = {
  backlog: 'backlog',
  canlam: 'todo',
  todo: 'todo',
  danglam: 'doing',
  doing: 'doing',
};

const DAILY = new Set(['hangngay', 'daily', 'moingay', 'everyday']);

/** weekday words → 0 = Monday … 6 = Sunday */
const WEEKDAYS: Record<string, number> = {
  t2: 0,
  thu2: 0,
  mon: 0,
  monday: 0,
  t3: 1,
  thu3: 1,
  tue: 1,
  tuesday: 1,
  t4: 2,
  thu4: 2,
  wed: 2,
  wednesday: 2,
  t5: 3,
  thu5: 3,
  thu: 3,
  thursday: 3,
  t6: 4,
  thu6: 4,
  fri: 4,
  friday: 4,
  t7: 5,
  thu7: 5,
  sat: 5,
  saturday: 5,
  cn: 6,
  chunhat: 6,
  sun: 6,
  sunday: 6,
};

/** A deadline word relative to `today` ('YYYY-MM-DD'), or null. */
export function parseDueWord(word: string, today: string): string | null {
  const w = norm(word);
  if (!w) return null;
  if (['homnay', 'hn', 'nay', 'today'].includes(w)) return today;
  if (['mai', 'ngaymai', 'tomorrow', 'tmr'].includes(w)) return addDays(today, 1);
  if (['mot', 'ngaymot', 'kia'].includes(w)) return addDays(today, 2);
  const wd = weekdayIndex(parseDateKey(today));
  if (['cuoituan', 'weekend'].includes(w)) return addDays(today, wd === 6 ? 7 : 6 - wd);
  if (['tuansau', 'nextweek'].includes(w)) return addDays(today, 7);
  if (w in WEEKDAYS) return addDays(today, (WEEKDAYS[w]! - wd + 7) % 7); // the coming one, today included
  const plus = /^\+(\d{1,3})$/.exec(w);
  if (plus) return addDays(today, Number(plus[1]));
  const dm = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/.exec(word);
  if (dm) {
    const pad = (n: number) => String(n).padStart(2, '0');
    const [, d, m, y] = dm;
    const thisYear = Number(today.slice(0, 4));
    let year = y ? (y.length === 2 ? 2000 + Number(y) : Number(y)) : thisYear;
    let key = `${year}-${pad(Number(m))}-${pad(Number(d))}`;
    if (!isValidDateKey(key)) return null;
    // without a year, a date already past this year means next year
    if (!y && key < today) {
      year += 1;
      key = `${year}-${pad(Number(m))}-${pad(Number(d))}`;
      if (!isValidDateKey(key)) return null;
    }
    return key;
  }
  return null;
}

function parseEstimate(s: string): number | null {
  const m = /^(?:(\d{1,2})h(\d{1,2})?|(\d{1,4})(?:p|m|ph|min|phut)?)$/.exec(norm(s));
  if (!m) return null;
  const min = m[3] != null ? Number(m[3]) : Number(m[1]) * 60 + Number(m[2] ?? 0);
  return min >= 1 && min <= ESTIMATE_MAX ? min : null;
}

function readToken(word: string, today: string): QuickToken | null {
  if (word.length < 2) return null;
  const head = word[0];
  const rest = word.slice(1);
  if (head === '#') {
    const name = cleanText(rest.replace(/_/g, ' '));
    return name && !/^#+$/.test(rest) ? { type: 'tag', value: name } : null;
  }
  if (head === '!') {
    if (/^!+$/.test(rest)) return { type: 'priority', value: 2 };
    const p = PRIORITY[norm(rest)];
    return p == null ? null : { type: 'priority', value: p };
  }
  if (head === '@') {
    const d = parseDueWord(rest, today);
    return d ? { type: 'due', value: d } : null;
  }
  if (head === '*') {
    const w = norm(rest);
    if (DAILY.has(w)) return { type: 'kind', value: 'daily' };
    const s = STATUS[w];
    return s ? { type: 'status', value: s } : null;
  }
  if (head === '~') {
    const e = parseEstimate(rest);
    return e == null ? null : { type: 'estimate', value: e };
  }
  return null;
}

export function parseQuickAdd(text: string, today: string): QuickAdd {
  const out: QuickAdd = {
    title: '',
    tags: [],
    priority: null,
    dueDate: null,
    kind: null,
    status: null,
    estimateMin: null,
    tokens: [],
  };
  const words: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const tok = readToken(word, today);
    if (!tok) {
      words.push(word);
      continue;
    }
    out.tokens.push(tok);
    if (tok.type === 'tag') {
      if (!out.tags.some((n) => foldVi(n) === foldVi(tok.value))) out.tags.push(tok.value);
    } else if (tok.type === 'priority') out.priority = tok.value;
    else if (tok.type === 'due') out.dueDate = tok.value;
    else if (tok.type === 'kind') out.kind = tok.value;
    else if (tok.type === 'status') out.status = tok.value;
    else out.estimateMin = tok.value;
  }
  out.title = cleanText(words.join(' '));
  return out;
}
