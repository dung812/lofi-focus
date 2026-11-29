/**
 * Rain hysteresis for the scene.
 *
 * A "rain-driving" ambience (City rain) switches the scene to its rain variant:
 *  - off → on when volume ≥ RAIN_ON (10 %)
 *  - on → off when volume < RAIN_OFF (5 %)
 *  - in between the state does not change (hysteresis)
 * A change only takes effect after it has been requested continuously for RAIN_DEBOUNCE_MS, so wiggling a slider
 * around a threshold never flickers the scene. Pure: state in, state out, time passed in.
 */

export const RAIN_ON = 10;
export const RAIN_OFF = 5;
export const RAIN_DEBOUNCE_MS = 400;

export interface RainState {
  raining: boolean;
  /** Time (ms) since which the opposite state has been continuously wanted, or null when nothing is pending. */
  pendingSince: number | null;
}

export interface RainConfig {
  on: number;
  off: number;
  debounceMs: number;
}

export const DEFAULT_RAIN_CONFIG: RainConfig = { on: RAIN_ON, off: RAIN_OFF, debounceMs: RAIN_DEBOUNCE_MS };

/** State to start from. `immediate` skips the debounce, used when restoring a saved mix on load. */
export function initialRain(volume: number, cfg: RainConfig = DEFAULT_RAIN_CONFIG): RainState {
  return { raining: volume >= cfg.on, pendingSince: null };
}

/** The state the volume asks for right now, given the current one (this is where the two thresholds live). */
export function wantedRain(raining: boolean, volume: number, cfg: RainConfig = DEFAULT_RAIN_CONFIG): boolean {
  if (raining) return volume >= cfg.off;
  return volume >= cfg.on;
}

export function stepRain(
  state: RainState,
  volume: number,
  now: number,
  cfg: RainConfig = DEFAULT_RAIN_CONFIG,
): RainState {
  const wanted = wantedRain(state.raining, volume, cfg);
  if (wanted === state.raining) {
    return state.pendingSince === null ? state : { raining: state.raining, pendingSince: null };
  }
  const since = state.pendingSince ?? now;
  if (now - since >= cfg.debounceMs) return { raining: wanted, pendingSince: null };
  return state.pendingSince === since ? state : { raining: state.raining, pendingSince: since };
}

/** When to call `stepRain` again so a pending change can complete without further input; null if nothing pending. */
export function nextRainCheck(state: RainState, cfg: RainConfig = DEFAULT_RAIN_CONFIG): number | null {
  return state.pendingSince === null ? null : state.pendingSince + cfg.debounceMs;
}
