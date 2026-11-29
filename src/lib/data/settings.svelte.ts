/**
 * UI settings in localStorage, versioned so a later build can migrate them.
 * v1: timeOfDay, batterySaver. v2 (Phase 2): + keepAwake. Older / partial data is read field by field, so nothing is lost.
 */
import { readJsonObject, writeStorage } from './storage';

const KEY = 'lofi.settings';
const VERSION = 2;

interface Stored {
  v: number;
  timeOfDay: 'day' | 'night';
  batterySaver: boolean;
  /** Keep the screen awake while the app is visible (Wake Lock). Off by default. */
  keepAwake: boolean;
}

const defaults: Stored = { v: VERSION, timeOfDay: 'night', batterySaver: false, keepAwake: false };

export function parseSettings(data: Record<string, unknown> | null): Stored {
  if (!data) return { ...defaults };
  return {
    v: VERSION,
    timeOfDay: data.timeOfDay === 'day' ? 'day' : 'night',
    batterySaver: data.batterySaver === true,
    keepAwake: data.keepAwake === true,
  };
}

class Settings {
  private initial = parseSettings(readJsonObject(KEY));
  timeOfDay = $state<'day' | 'night'>(this.initial.timeOfDay);
  batterySaver = $state<boolean>(this.initial.batterySaver);
  keepAwake = $state<boolean>(this.initial.keepAwake);

  constructor() {
    this.apply();
  }

  setTimeOfDay(v: 'day' | 'night'): void {
    this.timeOfDay = v;
    this.persist();
  }
  toggleTimeOfDay(): void {
    this.setTimeOfDay(this.timeOfDay === 'day' ? 'night' : 'day');
  }
  setBatterySaver(v: boolean): void {
    this.batterySaver = v;
    this.persist();
    this.apply();
  }
  setKeepAwake(v: boolean): void {
    this.keepAwake = v;
    this.persist();
  }

  private apply(): void {
    if (typeof document !== 'undefined')
      document.documentElement.dataset.batterySaver = String(this.batterySaver);
  }
  private persist(): void {
    writeStorage(
      KEY,
      JSON.stringify({
        v: VERSION,
        timeOfDay: this.timeOfDay,
        batterySaver: this.batterySaver,
        keepAwake: this.keepAwake,
      } satisfies Stored),
    );
  }
}

export const settings = new Settings();
