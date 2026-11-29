/** Text helpers (pure, no React Native imports). */

const GROUPS: [string, string][] = [
  ['a', 'àáạảãâầấậẩẫăằắặẳẵ'],
  ['e', 'èéẹẻẽêềếệểễ'],
  ['i', 'ìíịỉĩ'],
  ['o', 'òóọỏõôồốộổỗơờớợởỡ'],
  ['u', 'ùúụủũưừứựửữ'],
  ['y', 'ỳýỵỷỹ'],
  ['d', 'đ'],
];

const FOLD: Record<string, string> = {};
for (const [base, chars] of GROUPS) for (const c of chars) FOLD[c] = base;

/**
 * Lower-case and strip Vietnamese diacritics ("Tiếng Việt" -> "tieng viet"), so search works
 * with or without accents. A lookup table instead of String.normalize keeps it engine-independent.
 */
export function foldVi(s: string): string {
  const lower = s.toLowerCase();
  let out = '';
  for (const ch of lower) out += FOLD[ch] ?? ch;
  return out;
}

/** Every whitespace-separated word of `query` appears in one of `fields` (accent-insensitive). */
export function matchesQuery(query: string, ...fields: string[]): boolean {
  const words = foldVi(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = foldVi(fields.join(' '));
  return words.every((w) => hay.includes(w));
}

/** Trim and collapse inner whitespace. */
export function cleanText(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}
