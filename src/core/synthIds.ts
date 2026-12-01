/**
 * The ambient sounds the app makes by code, by id, and how a manifest entry points at one (`synth:<id>`). Tiny on purpose: the
 * manifest, the engine and the credits page need these names at start-up, while the sounds themselves (core/ambienceSynth.ts,
 * a few thousand lines of arithmetic) are loaded only when a sound is first turned up.
 */
export const SYNTH_IDS = [
  'city-traffic',
  'city-rain',
  'people-talking',
  'fireplace',
  'campfire',
  'fan',
  'wind-chimes',
  'forest',
  'forest-rain',
  'birds',
  'wind',
  'river',
  'waves',
  'ocean',
  'summer-storm',
  'blizzard',
] as const;
export type SynthId = (typeof SYNTH_IDS)[number];

export const isSynthId = (id: string): id is SynthId => (SYNTH_IDS as readonly string[]).includes(id);

/** Where the engine finds a sound made by code: `synth:<id>` instead of a file path. */
export const SYNTH_PREFIX = 'synth:';
export const synthSrc = (id: string): string => `${SYNTH_PREFIX}${id}`;
/** `synth:rain` → the id, anything else (a file path) → null. */
export const parseSynthSrc = (src: string): SynthId | null => {
  const id = src.startsWith(SYNTH_PREFIX) ? src.slice(SYNTH_PREFIX.length) : '';
  return isSynthId(id) ? id : null;
};
