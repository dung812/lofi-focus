/** Reads a duration token such as `--dur-slow` (e.g. "420ms", or "0ms" when motion is off) as milliseconds. */
export function cssMs(name: string): number {
  if (typeof document === 'undefined') return 0;
  return parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;
}
