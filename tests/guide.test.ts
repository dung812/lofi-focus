import { describe, expect, it } from 'vitest';
import { vi } from '../src/lib/i18n/vi';
import { en } from '../src/lib/i18n/en';
import { wsVi } from '../src/lib/workspace/messages/vi';
import { wsEn } from '../src/lib/workspace/messages/en';
import { GUIDE, guideKeys } from '../src/lib/workspace/guide';
import { GROUP_MODES } from '../src/core/taskGroups';
import { WS_VIEWS } from '../src/core/workspace';

/** Keys the task board builds at run time (template strings), so the dictionary test alone cannot see them. */
const dynamicKeys = [
  ...guideKeys(),
  ...WS_VIEWS.map((v) => `ws.view.${v}`),
  ...GROUP_MODES.map((g) => `ws.group.${g}`),
  ...['overdue', 'today', 'tomorrow', 'week', 'later', 'none', 'daily'].map((b) => `ws.group.due.${b}`),
  ...[0, 1, 2].map((p) => `ws.group.priority.${p}`),
  ...['today', 'daily', 'seasonal', 'backlog', 'archive'].map((v) => `ws.empty.${v}`),
  ...['manual', 'priority', 'due', 'newest', 'title'].map((s) => `todo.sort.${s}`),
  ...['done', 'moved', 'changed', 'archived', 'deleted'].map((k) => `ws.bulk.${k}`),
];

const allVi: Record<string, string> = { ...vi, ...wsVi };
const allEn: Record<string, string> = { ...en, ...wsEn };

describe('task board dictionary, guide and dynamic keys', () => {
  it('the board dictionary has the same keys in both languages, none empty, none shadowing the app dictionary', () => {
    expect(Object.keys(wsEn).sort()).toEqual(Object.keys(wsVi).sort());
    for (const [k, v] of [...Object.entries(wsVi), ...Object.entries(wsEn)]) expect(v.trim(), k).not.toBe('');
    expect(Object.keys(wsVi).filter((k) => k in vi)).toEqual([]);
  });

  it('every key built at run time exists in Vietnamese and English', () => {
    for (const k of dynamicKeys) {
      expect(allVi[k], `vi ${k}`).toBeTruthy();
      expect(allEn[k], `en ${k}`).toBeTruthy();
    }
  });

  it('sections have distinct ids and at least one item', () => {
    expect(new Set(GUIDE.map((s) => s.id)).size).toBe(GUIDE.length);
    for (const s of GUIDE) expect(s.items).toBeGreaterThan(0);
  });

  it('no guide item is left over in the dictionary (counts match)', () => {
    const used = new Set(guideKeys());
    const extra = Object.keys(wsVi).filter((k) => /^guide\.[a-z]+\.\d+\./.test(k) && !used.has(k));
    expect(extra).toEqual([]);
  });
});
