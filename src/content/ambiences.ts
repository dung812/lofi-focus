import type { AmbienceDef, AmbienceGroup } from './types';
import { isPublicBuild, onlyEnabled } from './packs.ts';

const a = (id: string, group: AmbienceGroup, extra: Partial<AmbienceDef> = {}): AmbienceDef => ({
  id,
  pack: 'lofi-co-legacy',
  group,
  nameKey: `ambience.${id}`,
  src: `/assets/ambience/${id}.mp3`,
  icon: `/assets/ui/ambience-icons/${id}.svg`,
  ...extra,
});

/**
 * 15 âm nền, chia 4 nhóm cho giao diện Mixer. Source cũ chỉ có 13 icon: Ocean dùng icon Waves, Forest Rain dùng icon City rain.
 * All of them come from lofi.co (pack `lofi-co-legacy`, local-only): the public build has no ambient sounds until a set with a
 * clear licence is added here under another pack. A function, so the definitions are dropped from the public bundle.
 */
const localAmbiences = (): AmbienceDef[] => [
  a('city-traffic', 'city'),
  a('city-rain', 'city', { drivesRain: true }),
  a('people-talking', 'city'),
  a('fireplace', 'cozy'),
  a('campfire', 'cozy'),
  a('fan', 'cozy'),
  a('forest', 'nature'),
  a('forest-rain', 'nature', { icon: '/assets/ui/ambience-icons/city-rain.svg' }),
  a('birds', 'nature'),
  a('wind', 'nature'),
  a('river', 'nature'),
  a('waves', 'waterWeather'),
  a('ocean', 'waterWeather', { icon: '/assets/ui/ambience-icons/waves.svg' }),
  a('summer-storm', 'waterWeather'),
  a('blizzard', 'waterWeather'),
];

export const allAmbiences: AmbienceDef[] = isPublicBuild ? [] : localAmbiences();

export const groups: AmbienceGroup[] = ['city', 'cozy', 'nature', 'waterWeather'];
export const ambiences = (): AmbienceDef[] => onlyEnabled(allAmbiences);
