import type { AmbienceDef, AmbienceGroup } from './types';
import { synthSrc } from '../core/synthIds.ts';
import { isPublicBuild, onlyEnabled } from './packs.ts';

/**
 * The 16 ambient sounds, in 4 groups for the mixer. Ids, groups, names and icons are the same for both sets of sounds below,
 * so a saved mix, a preset or a share link works with either.
 *
 * The icons are Lucide icon names (see lib/audio/ambienceIcons.ts).
 */
type Spec = [id: string, group: AmbienceGroup, icon: string, extra?: Partial<AmbienceDef>];
const SPEC: Spec[] = [
  ['city-traffic', 'city', 'car-front'],
  ['city-rain', 'city', 'cloud-rain', { drivesRain: true }],
  ['people-talking', 'city', 'users'],
  ['fireplace', 'cozy', 'flame'],
  ['campfire', 'cozy', 'flame-kindling'],
  ['fan', 'cozy', 'fan'],
  ['wind-chimes', 'cozy', 'bell-ring'],
  ['forest', 'nature', 'trees'],
  ['forest-rain', 'nature', 'cloud-drizzle'],
  ['birds', 'nature', 'bird'],
  ['wind', 'nature', 'wind'],
  ['river', 'nature', 'droplets'],
  ['waves', 'waterWeather', 'waves'],
  ['ocean', 'waterWeather', 'sailboat'],
  ['summer-storm', 'waterWeather', 'cloud-lightning'],
  ['blizzard', 'waterWeather', 'snowflake'],
];

const build = (pack: string, src: (id: string) => string): AmbienceDef[] =>
  SPEC.map(([id, group, icon, extra]) => ({
    id,
    pack,
    group,
    nameKey: `ambience.${id}`,
    src: src(id),
    icon,
    ...extra,
  }));

/**
 * Sounds that are recordings instead of code: a file `src`, the pack that holds it and, when the licence asks for it, the
 * credit. The sounds made by code for the same ids stay in core/ambienceSynth.ts as a fallback.
 */
const RECORDINGS: Record<string, Partial<AmbienceDef>> = {
  // the owner's recording: a 30 s loop cut from "Gentle Rain"
  'city-rain': { pack: 'own-sounds', src: '/assets/ambience/gentle-rain.mp3' },
  // chosen by Dung (2026-12-01): only chimes, no wind; an 80 s seamless loop cut from the 2 min recording, +4 dB
  'wind-chimes': {
    pack: 'cc-sounds',
    src: '/assets/ambience/wind-chimes-juskiddink.mp3',
    credit: {
      title: 'Chimes.wav',
      artist: 'juskiddink',
      sourceUrl: 'https://freesound.org/s/86277/',
      license: { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
    },
  },
};

/**
 * The sounds of the app, in every build: made by code (core/ambienceSynth.ts, source `synth:<id>`, rendered by the engine the
 * first time they are turned up), except the recordings above.
 */
const originalAmbiences = (): AmbienceDef[] =>
  build('core', synthSrc).map((a) => ({ ...a, ...RECORDINGS[a.id] }));

/**
 * The recordings that came with lofi.co (personal use only, local-only pack: never in the deployed build). Nothing uses them
 * unless this machine asks: put `VITE_LOFI_CO_SOUNDS=true` in a `.env.local` file (not committed) to hear them instead of the
 * sounds above, for example to compare (the city rain too). They also have to be listed for the public build, which removes their files.
 */
export const localAmbiences = (): AmbienceDef[] =>
  build('lofi-co-legacy', (id) => `/assets/ambience/${id}.mp3`).filter((a) => !NOT_IN_LOFI_CO.has(a.id));

/** Sounds lofi.co never had: they stay the app's own even when the lofi.co recordings are switched on. */
const NOT_IN_LOFI_CO = new Set(['wind-chimes']);

/** The lofi.co recordings where one exists, the app's own sound for the rest (same order as the mixer). */
export const withLofiCoRecordings = (): AmbienceDef[] => {
  const recorded = new Map(localAmbiences().map((a) => [a.id, a]));
  return originalAmbiences().map((a) => recorded.get(a.id) ?? a);
};

declare const process: { env?: Record<string, string | undefined> } | undefined;
const flag = (): string | undefined => {
  // Node (the Playwright specs import the manifests) reads the process environment, the browser build reads Vite's
  const fromNode = typeof process !== 'undefined' ? process?.env?.VITE_LOFI_CO_SOUNDS : undefined;
  return fromNode ?? (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_LOFI_CO_SOUNDS;
};

export const allAmbiences: AmbienceDef[] =
  !isPublicBuild && flag() === 'true' ? withLofiCoRecordings() : originalAmbiences();

export const groups: AmbienceGroup[] = ['city', 'cozy', 'nature', 'waterWeather'];
export const ambiences = (): AmbienceDef[] => onlyEnabled(allAmbiences);
