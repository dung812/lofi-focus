/** Tags: pure helpers (no React Native imports → unit-testable). */
import { cleanText, foldVi } from './text';

export interface Tag {
  id: string;
  name: string;
  /** '#RRGGBB' from TAG_COLORS */
  color: string;
  createdAt: number;
  updatedAt: number;
}

/** Palette tuned for the dark "Ember Hours" surfaces (readable as text and as a dot). */
export const TAG_COLORS = [
  '#FF6B57', // cà chua
  '#FFB547', // hổ phách
  '#35D0A0', // xanh lá
  '#5AA9FF', // xanh dương
  '#B48CFF', // tím
  '#FF7EB6', // hồng
  '#4FD1E8', // xanh ngọc
  '#C9E86B', // chanh
  '#E8A87C', // cát
  '#9AA4B8', // xám xanh
] as const;

export const TAG_NAME_MAX = 24;

export function normalizeTagName(name: string): string {
  return cleanText(name).slice(0, TAG_NAME_MAX);
}

export type TagNameError = 'tag.error.empty' | 'tag.error.duplicate';

/** i18n key of the error (UI translates it) or null when the name is OK. */
export function validateTagName(name: string, tags: Tag[], excludeId?: string): TagNameError | null {
  const n = normalizeTagName(name);
  if (!n) return 'tag.error.empty';
  const key = foldVi(n);
  if (tags.some((t) => t.id !== excludeId && foldVi(t.name) === key)) return 'tag.error.duplicate';
  return null;
}

/** The palette color used by the fewest tags (first one on ties), so new tags look distinct. */
export function nextTagColor(tags: Tag[]): string {
  const count = new Map<string, number>();
  TAG_COLORS.forEach((c) => count.set(c, 0));
  tags.forEach((t) => count.set(t.color, (count.get(t.color) ?? 0) + 1));
  let best: string = TAG_COLORS[0];
  for (const c of TAG_COLORS) if ((count.get(c) ?? 0) < (count.get(best) ?? 0)) best = c;
  return best;
}

export function sortTags(tags: Tag[]): Tag[] {
  return [...tags].sort((a, b) => a.name.localeCompare(b.name, 'vi'));
}

/** Tasks carrying `tagId` (null = no filter). `taskTags`: task id -> tag ids. */
export function filterByTag<T extends { id: string }>(
  tasks: T[],
  taskTags: Record<string, string[]>,
  tagId: string | null,
): T[] {
  if (!tagId) return tasks;
  return tasks.filter((t) => (taskTags[t.id] ?? []).includes(tagId));
}

/** Tag objects of a task in display order (by name), skipping ids that no longer exist. */
export function tagsOf(taskId: string, taskTags: Record<string, string[]>, byId: Record<string, Tag>): Tag[] {
  return sortTags((taskTags[taskId] ?? []).map((id) => byId[id]).filter((t): t is Tag => !!t));
}

/** How many live tasks use each tag. */
export function tagUsage(taskTags: Record<string, string[]>): Record<string, number> {
  const out: Record<string, number> = {};
  Object.values(taskTags).forEach((ids) => ids.forEach((id) => (out[id] = (out[id] ?? 0) + 1)));
  return out;
}
