/**
 * `lofi.settings` — UI settings in localStorage, versioned so a later build can migrate them.
 * v1: timeOfDay, batterySaver. v2: + keepAwake. v3 (Phase 3): + autoImmersive and the `pomodoro` group.
 * Older / partial data is read field by field, so nothing is lost; unreadable data gives the defaults.
 */
import { DEFAULT_POMODORO, normalizePomodoro, type PomodoroSettings } from './pomodoroSettings';

export const SETTINGS_KEY = 'lofi.settings';
export const SETTINGS_VERSION = 3;

export interface SettingsData {
  v: number;
  timeOfDay: 'day' | 'night';
  batterySaver: boolean;
  /** Keep the screen awake while the app is visible (Wake Lock). Off by default. */
  keepAwake: boolean;
  /** Fade the UI out a few seconds after the last input while a focus phase runs. */
  autoImmersive: boolean;
  /** Day / night follows the device clock (added in Phase 4C, no version bump: older data reads as off). */
  autoDayNight: boolean;
  /** The chosen scene; '' = the default scene (an unknown id also falls back to it, see content/scenes.ts). */
  sceneId: string;
  pomodoro: PomodoroSettings;
}

export const DEFAULT_SETTINGS: SettingsData = {
  v: SETTINGS_VERSION,
  timeOfDay: 'night',
  batterySaver: false,
  keepAwake: false,
  autoImmersive: true,
  autoDayNight: false,
  sceneId: '',
  pomodoro: DEFAULT_POMODORO,
};

export function parseSettings(data: Record<string, unknown> | null): SettingsData {
  if (!data) return { ...DEFAULT_SETTINGS, pomodoro: { ...DEFAULT_POMODORO } };
  return {
    v: SETTINGS_VERSION,
    timeOfDay: data.timeOfDay === 'day' ? 'day' : 'night',
    batterySaver: data.batterySaver === true,
    keepAwake: data.keepAwake === true,
    autoImmersive: typeof data.autoImmersive === 'boolean' ? data.autoImmersive : true,
    autoDayNight: data.autoDayNight === true,
    sceneId: typeof data.sceneId === 'string' && data.sceneId.length <= 60 ? data.sceneId : '',
    pomodoro: normalizePomodoro(data.pomodoro),
  };
}
