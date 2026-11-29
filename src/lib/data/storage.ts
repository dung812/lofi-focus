/** localStorage that never throws (private windows, blocked site data, quota). */

export function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* ignore: the app keeps working without persistence */
  }
}

/** Parses a stored JSON object, or returns null when missing / corrupt / not an object. */
export function readJsonObject(key: string): Record<string, unknown> | null {
  const raw = readStorage(key);
  if (!raw) return null;
  try {
    const data: unknown = JSON.parse(raw);
    return typeof data === 'object' && data !== null && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}
