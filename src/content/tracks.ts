import type { Mood, TrackDef } from './types';
import { onlyEnabled } from './packs.ts';

/** Public URL of a music file: files live in a folder per mood, public/assets/music/<mood>/<id>.mp3 */
const musicSrc = (mood: Mood, id: string) => `/assets/music/${mood}/${id}.mp3`;

const FMA = 'https://freemusicarchive.org/music';
const CC_BY_3 = { name: 'CC BY 3.0', url: 'https://creativecommons.org/licenses/by/3.0/' };
// Kept for tracks under CC BY-SA (the Quantum Jazz entry below is currently commented out).
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const CC_BY_SA_3 = { name: 'CC BY-SA 3.0', url: 'https://creativecommons.org/licenses/by-sa/3.0/' };

/** A track from an external source: keeps the original title, author and licence. */
const ext = (id: string, mood: Mood, meta: Partial<TrackDef>): TrackDef => ({
  id,
  pack: 'cc-music',
  mood,
  src: musicSrc(mood, id),
  ...meta,
});

/**
 * Jazz tracks added after the lofi.co set, picked by all-time downloads on Free Music Archive among the jazz-tagged
 * tracks whose licence allows reuse (the two most downloaded, "when" and "Shackles", are NC and were skipped).
 * Downloads at the time of picking: 80,356 / 74,013 / 54,218. gainDb levels them to the lofi.co jazz tracks (≈ -16.4 dB RMS).
 */
export const allCcTracks: TrackDef[] = [
  // ext('quantum-jazz-if-i-cant-dance', 'jazz', {
  //   durationSec: 484.2,
  //   title: "If I Can't Dance It's Not My Revolution",
  //   artist: 'Quantum Jazz',
  //   license: CC_BY_SA_3,
  //   sourceUrl: `${FMA}/Quantum_Jazz/End_of_Line/`,
  //   gainDb: 4,
  // }),
  // ext('kevin-macleod-backed-vibes-clean', 'jazz', 228.4, {
  //   title: 'Backed Vibes Clean',
  //   artist: 'Kevin MacLeod',
  //   license: CC_BY_3,
  //   sourceUrl: `${FMA}/Kevin_MacLeod/Jazz_Sampler/Backed_Vibes_Clean_1973/`,
  //   gainDb: -1.5,
  // }),
  // no durationSec on purpose: the app measures it from the mp3 (this is how your own tracks work)
  ext('kevin-macleod-acidjazz', 'jazz', {
    title: 'AcidJazz',
    artist: 'Kevin MacLeod',
    license: CC_BY_3,
    sourceUrl: `${FMA}/Kevin_MacLeod/Jazz_Sampler/AcidJazz_1430/`,
    gainDb: 2,
  }),
];

/**
 * YOUR OWN TRACKS. To add a song: put the mp3 in public/assets/music/<mood>/ (chill, jazz, piano or sleepy), then add one line here, e.g.
 *
 *   own('my-jazz-song', 'jazz', { title: 'Song Name', artist: 'Artist' }),
 *
 *  - 1st argument: file name without ".mp3", inside the mood folder (also the track id, must be unique and never changed once used)
 *  - 2nd: 'chill' | 'jazz' | 'piano' | 'sleepy'
 *  - 3rd (optional): title shown in the UI (keep the source's name), artist, gainDb (volume trim, e.g. 3 or -2)
 * The length is measured by the app from the mp3 itself; no need to type it. (An old-style call with the length in
 * seconds as the 3rd argument, own('id', 'jazz', 215, { ... }), still works and skips the measuring.)
 * To remove a song: delete its line (and the mp3 file if you want the space back). A saved selection of a removed
 * track is ignored automatically.
 */
export function own(id: string, mood: Mood, meta?: Partial<TrackDef>): TrackDef;
export function own(id: string, mood: Mood, durationSec: number, meta?: Partial<TrackDef>): TrackDef;
export function own(id: string, mood: Mood, a?: number | Partial<TrackDef>, b?: Partial<TrackDef>): TrackDef {
  const meta = typeof a === 'object' ? a : (b ?? {});
  return {
    id,
    pack: 'personal',
    mood,
    src: musicSrc(mood, id),
    ...(typeof a === 'number' ? { durationSec: a } : {}),
    ...meta,
  };
}

export const myTracks: TrackDef[] = [
  own('hazelwood-at-ease', 'jazz', { title: 'Hazelwood At Ease', artist: 'At Ease' }),
  own('a-garden-in-a-dream', 'jazz', { title: 'A Garden in a Dream' }),
  own('ready-to-spring', 'jazz', { title: 'Ready to Spring' }),
  own('chasing-dreams', 'chill', { title: 'Chasing Dreams' }),
  own('nom-tunes-beneath-the-rain', 'chill', { title: 'Beneath the Rain', artist: 'Nom Tunes' }),
  own('nom-tunes-daydream', 'chill', { title: 'Daydream', artist: 'Nom Tunes' }),
  own('nom-tunes-finding-peace', 'chill', { title: 'Finding Peace', artist: 'Nom Tunes' }),
  own('peaceful-night', 'chill', { title: 'Peaceful Night' }),
  own('soothing-sky', 'chill', { title: 'Soothing Sky' }),
  own('its a-good-night', 'sleepy', { title: "It's a Good Night", artist: 'Nom Tunes' }),
  own('butterfly-piano-cover', 'piano', { title: 'Butterfly Piano Cover', artist: 'BTS' }),
];

export const allTracks: TrackDef[] = [...allCcTracks, ...myTracks];

export const moods: Mood[] = ['chill', 'jazz', 'piano', 'sleepy'];
export const tracks = (): TrackDef[] => onlyEnabled(allTracks);
export const tracksOfMood = (mood: Mood): TrackDef[] => tracks().filter((x) => x.mood === mood);
