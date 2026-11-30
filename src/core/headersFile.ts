/**
 * Reads a Cloudflare Pages `_headers` file and answers "which headers does this path get?", the way Pages does. Pure; used
 * by the deploy smoke script and by the tests, so the file that is deployed is the file that is checked.
 *
 * Rules: a line that starts at column 0 is a path pattern, the indented `Name: value` lines under it are its headers. In a
 * pattern `*` matches anything (a "splat") and `:name` matches one path segment. `#` starts a comment line. When several
 * patterns match, a header that appears in more than one is joined with ", " (that is what Pages does).
 */
export interface HeaderRule {
  pattern: string;
  headers: [name: string, value: string][];
}

export function parseHeadersFile(text: string): HeaderRule[] {
  const rules: HeaderRule[] = [];
  let current: HeaderRule | null = null;
  for (const raw of text.split(/\r?\n/)) {
    if (raw.trim() === '' || raw.trimStart().startsWith('#')) continue;
    if (!/^\s/.test(raw)) {
      current = { pattern: raw.trim(), headers: [] };
      rules.push(current);
      continue;
    }
    const line = raw.trim();
    const i = line.indexOf(':');
    if (!current || i <= 0) throw new Error(`_headers: cannot read the line "${line}"`);
    current.headers.push([line.slice(0, i).trim(), line.slice(i + 1).trim()]);
  }
  return rules;
}

const escapeRe = (s: string) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&');

/** Does `path` (like `/assets/music/a.mp3`) match a rule pattern? */
export function matchesPattern(pattern: string, path: string): boolean {
  const re = pattern
    .split('*')
    .map((part) =>
      part
        .split(/(:[A-Za-z]\w*)/)
        .map((p) => (/^:[A-Za-z]/.test(p) ? '[^/]+' : escapeRe(p)))
        .join(''),
    )
    .join('.*');
  return new RegExp(`^${re}$`).test(path);
}

/** The headers a response for `path` carries, names lower-cased, duplicate headers joined with ", ". */
export function headersFor(rules: readonly HeaderRule[], path: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rule of rules) {
    if (!matchesPattern(rule.pattern, path)) continue;
    for (const [name, value] of rule.headers) {
      const key = name.toLowerCase();
      out[key] = key in out ? `${out[key]}, ${value}` : value;
    }
  }
  return out;
}
