import type { Mood, TrackDef } from './types';
import { onlyEnabled } from './packs';

const t = (mood: Mood, index: number, durationSec: number): TrackDef => ({
  id: `${mood}${index}`,
  pack: 'lofi-co-legacy',
  mood,
  src: `/assets/music/${mood}${index}.mp3`,
  durationSec,
  index,
});

const legacyTracks: TrackDef[] = [
  t('sleepy', 1, 130.4),
  t('sleepy', 2, 195.5),
  t('sleepy', 3, 128),
  t('sleepy', 4, 133.1),
  t('jazz', 1, 132.8),
  t('jazz', 2, 110.7),
  t('jazz', 3, 158.1),
  t('chill', 1, 138.1),
  t('chill', 2, 109.1),
  t('chill', 3, 124),
];

const FMA = 'https://freemusicarchive.org/music';
const CC_BY_3 = { name: 'CC BY 3.0', url: 'https://creativecommons.org/licenses/by/3.0/' };
const CC_BY_SA_3 = { name: 'CC BY-SA 3.0', url: 'https://creativecommons.org/licenses/by-sa/3.0/' };

/** A track from an external source: keeps the original title, author and licence (never renamed to "Jazz 4"). */
const ext = (id: string, mood: Mood, meta: Partial<TrackDef>): TrackDef => ({
  id,
  pack: 'cc-music',
  mood,
  src: `/assets/music/${id}.mp3`,
  ...meta,
});

/**
 * Jazz tracks added after the lofi.co set, picked by all-time downloads on Free Music Archive among the jazz-tagged
 * tracks whose licence allows reuse (the two most downloaded, "when" and "Shackles", are NC and were skipped).
 * Downloads at the time of picking: 80,356 / 74,013 / 54,218. gainDb levels them to the lofi.co jazz tracks (≈ -16.4 dB RMS).
 */
export const allCcTracks: TrackDef[] = [
  ext('quantum-jazz-if-i-cant-dance', 'jazz', {
    durationSec: 484.2,
    title: "If I Can't Dance It's Not My Revolution",
    artist: 'Quantum Jazz',
    license: CC_BY_SA_3,
    sourceUrl: `${FMA}/Quantum_Jazz/End_of_Line/`,
    gainDb: 4,
  }),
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
 * YOUR OWN TRACKS. To add a song: put the mp3 in public/assets/music/, then add one line here, e.g.
 *
 *   own('my-jazz-song', 'jazz', { title: 'Song Name', artist: 'Artist' }),
 *
 *  - 1st argument: file name without ".mp3" (also the track id, must be unique and never changed once used)
 *  - 2nd: 'chill' | 'jazz' | 'sleepy'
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
    src: `/assets/music/${id}.mp3`,
    ...(typeof a === 'number' ? { durationSec: a } : {}),
    ...meta,
  };
}

export const myTracks: TrackDef[] = [
  /**
   * 'my-jazz-song'	Tên file bỏ đuôi .mp3. Đây cũng là id của bài, phải duy nhất và không nên đổi về sau.
   * 'jazz'	Mục nhạc: 'chill', 'jazz' hoặc 'sleepy'.
   * 215	Độ dài tính bằng giây (3 phút 35 giây = 215). Chỉ để hiển thị trong danh sách, ước chừng cũng được. Xem độ dài ở Windows Explorer → Properties → Details → Length.
   * { title, artist, gainDb }	Không bắt buộc. title là tên hiện trên giao diện (nên giữ đúng tên gốc), artist là nghệ sĩ. gainDb chỉnh to nhỏ riêng cho bài, ví dụ 3 hoặc -2, nếu bài nghe nhỏ hay to hơn bài khác.
   */
  // own('my-jazz-song', 'jazz', 215, { title: 'Song Name', artist: 'Artist' }),
  own('hazelwood-at-ease', 'jazz', { title: 'Hazelwood At Ease', artist: 'At Ease' }),
];

export const allTracks: TrackDef[] = [...legacyTracks, ...allCcTracks, ...myTracks];

export const moods: Mood[] = ['chill', 'jazz', 'sleepy'];
export const tracks = (): TrackDef[] => onlyEnabled(allTracks);
export const tracksOfMood = (mood: Mood): TrackDef[] => tracks().filter((x) => x.mood === mood);
