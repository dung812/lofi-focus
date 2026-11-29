/**
 * Reads a duration token such as `--dur-slow` as milliseconds (0 when motion is off).
 *
 * The tokens are `calc(420ms * var(--motion))`: `getPropertyValue` on the root returns that text unevaluated, so it
 * cannot be parsed directly. Instead a throw-away element uses the token as its `transition-duration` and the browser's
 * computed value ("0.42s") is read back.
 */
export function cssMs(name: string): number {
  if (typeof document === 'undefined') return 0;
  const el = document.createElement('span');
  el.style.cssText = `position:absolute;visibility:hidden;pointer-events:none;transition-duration:var(${name})`;
  document.documentElement.appendChild(el);
  const raw = getComputedStyle(el).transitionDuration.split(',')[0]?.trim() ?? '';
  el.remove();
  const n = parseFloat(raw);
  if (!Number.isFinite(n)) return 0;
  return raw.endsWith('ms') ? n : n * 1000;
}
