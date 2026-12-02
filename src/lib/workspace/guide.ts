/**
 * The task guide (Bảng việc → Hướng dẫn): which sections, how many items each. The words are in the i18n dictionaries:
 * `guide.<id>.title`, `guide.<id>.summary`, `guide.<id>.<n>.lead`, `guide.<id>.<n>.text` (n from 1).
 * `code`: the leads are things to type (syntax, keys) and are shown as such.
 * Keep it in sync with the features (tests/guide.test.ts checks that every key exists in both languages).
 */
export interface GuideSection {
  id: string;
  items: number;
  code?: boolean;
}

export const GUIDE: GuideSection[] = [
  { id: 'start', items: 4 },
  { id: 'kinds', items: 5 },
  { id: 'flow', items: 4 },
  { id: 'organize', items: 7 },
  { id: 'board', items: 7 },
  { id: 'quick', items: 6, code: true },
  { id: 'focus', items: 3 },
  { id: 'bulk', items: 2 },
  { id: 'keys', items: 10, code: true },
  { id: 'tips', items: 5 },
];

/** Every i18n key the guide uses. */
export function guideKeys(): string[] {
  return GUIDE.flatMap((s) => [
    `guide.${s.id}.title`,
    `guide.${s.id}.summary`,
    ...Array.from({ length: s.items }, (_, i) => [
      `guide.${s.id}.${i + 1}.lead`,
      `guide.${s.id}.${i + 1}.text`,
    ]).flat(),
  ]);
}
