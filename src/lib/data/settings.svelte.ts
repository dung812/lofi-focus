/** UI settings in localStorage. Parsing / versioning is pure and tested in src/core/settingsStorage.ts. */
import { normalizePomodoro, type PomodoroSettings } from '$core/pomodoroSettings';
import { SETTINGS_KEY, SETTINGS_VERSION, parseSettings, type SettingsData } from '$core/settingsStorage';
import { touchPrefs } from './prefsMeta';
import { readJsonObject, writeStorage } from './storage';

class Settings {
  private initial = parseSettings(readJsonObject(SETTINGS_KEY));
  timeOfDay = $state<'day' | 'night'>(this.initial.timeOfDay);
  batterySaver = $state<boolean>(this.initial.batterySaver);
  keepAwake = $state<boolean>(this.initial.keepAwake);
  autoImmersive = $state<boolean>(this.initial.autoImmersive);
  pomodoro = $state<PomodoroSettings>(this.initial.pomodoro);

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
  setAutoImmersive(v: boolean): void {
    this.autoImmersive = v;
    this.persist();
  }
  /** Merge a partial change; every field is validated / clamped again. */
  setPomodoro(patch: Partial<PomodoroSettings>): void {
    this.pomodoro = normalizePomodoro({ ...this.pomodoro, ...patch });
    this.persist();
    touchPrefs();
  }
  /** Settings that arrived from another device (sync): applied and saved, the change time is theirs. */
  applyRemotePomodoro(p: PomodoroSettings): void {
    this.pomodoro = normalizePomodoro(p);
    this.persist();
  }

  private apply(): void {
    if (typeof document !== 'undefined')
      document.documentElement.dataset.batterySaver = String(this.batterySaver);
  }
  private persist(): void {
    writeStorage(
      SETTINGS_KEY,
      JSON.stringify({
        v: SETTINGS_VERSION,
        timeOfDay: this.timeOfDay,
        batterySaver: this.batterySaver,
        keepAwake: this.keepAwake,
        autoImmersive: this.autoImmersive,
        pomodoro: $state.snapshot(this.pomodoro),
      } satisfies SettingsData),
    );
  }
}

export const settings = new Settings();
