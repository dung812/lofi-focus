import type { AmbienceDef, AmbienceGroup } from './types';
import { onlyEnabled } from './packs.ts';

/**
 * The 16 ambient sounds, in 4 groups for the mixer. Ids, groups, names and icons never change, so a saved mix, a preset or
 * a share link keeps working whatever file plays behind an id.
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

/** The pack of the ambient sound effects. */
export const AMBIENCE_PACK = 'ambience-sounds';

/**
 * Sounds with their own source and credit. Wind chimes, Dung's choice (2026-12-01): only chimes, no wind; an 80 s seamless loop
 * cut from the 2 min recording, +4 dB.
 */
const OWN_SOURCE: Record<string, Partial<AmbienceDef>> = {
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
 * Every build plays the recordings `public/assets/ambience/<id>.mp3` (see scripts/optimize-assets.mjs), except the sounds
 * listed above. The sounds made by code
 * (core/ambienceSynth.ts, source `synth:<id>`) are still supported by the engine but no manifest entry uses them now.
 */
export const allAmbiences: AmbienceDef[] = SPEC.map(([id, group, icon, extra]) => ({
  id,
  pack: AMBIENCE_PACK,
  group,
  nameKey: `ambience.${id}`,
  src: `/assets/ambience/${id}.mp3`,
  icon,
  ...extra,
  ...OWN_SOURCE[id],
}));

export const groups: AmbienceGroup[] = ['city', 'cozy', 'nature', 'waterWeather'];
export const ambiences = (): AmbienceDef[] => onlyEnabled(allAmbiences);
