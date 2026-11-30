/** UI settings in localStorage. Parsing / versioning is pure and tested in src/core/settingsStorage.ts. */
import { msUntilSwitch, timeOfDayAt } from '$core/dayNight';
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
  autoDayNight = $state<boolean>(this.initial.autoDayNight);
  /** '' = the default scene */
  sceneId = $state<string>(this.initial.sceneId);
  private dayNightTimer: ReturnType<typeof setTimeout> | undefined;
  pomodoro = $state<PomodoroSettings>(this.initial.pomodoro);

  constructor() {
    this.apply();
  }

  /** Called once at start-up: when automatic day / night is on, follow the clock (and keep following it). */
  startDayNight(): void {
    this.followClock();
    if (typeof document !== 'undefined')
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') this.followClock();
      });
  }

  /** An explicit choice (the dock button, a preset, a share link) wins over the clock, so it turns automatic mode off. */
  setTimeOfDay(v: 'day' | 'night'): void {
    this.timeOfDay = v;
    if (this.autoDayNight) this.setAutoDayNight(false);
    else this.persist();
  }

  setSceneId(id: string): void {
    this.sceneId = id;
    this.persist();
  }
  setAutoDayNight(on: boolean): void {
    this.autoDayNight = on;
    this.persist();
    this.followClock();
  }

  /** Sets day / night from the clock now and plans the next switch at 06:00 or 18:00 (a timeout, not a polling interval). */
  private followClock(): void {
    clearTimeout(this.dayNightTimer);
    if (!this.autoDayNight) return;
    const now = new Date();
    const want = timeOfDayAt(now);
    if (this.timeOfDay !== want) {
      this.timeOfDay = want;
      this.persist();
    }
    this.dayNightTimer = setTimeout(() => this.followClock(), msUntilSwitch(now) + 50);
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
        autoDayNight: this.autoDayNight,
        sceneId: this.sceneId,
        pomodoro: $state.snapshot(this.pomodoro),
      } satisfies SettingsData),
    );
  }
}

export const settings = new Settings();
