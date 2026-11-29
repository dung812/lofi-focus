/**
 * When the synced preferences (pomodoro settings + language) last changed, as epoch ms in localStorage. Those two live in
 * different places and have no `updatedAt` of their own; sync needs one value to decide which device's copy is newer.
 * 0 means "never changed by the user": such a device never pushes its defaults over another device's choices.
 */
import { readStorage, writeStorage } from './storage';

const KEY = 'lofi.prefsAt';

export function prefsAt(): number {
  const n = Number(readStorage(KEY));
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

export function touchPrefs(at: number = Date.now()): void {
  writeStorage(KEY, String(Math.floor(at)));
}
