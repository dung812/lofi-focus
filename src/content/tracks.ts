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

export const allTracks: TrackDef[] = [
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

export const moods: Mood[] = ['chill', 'jazz', 'sleepy'];
export const tracks = (): TrackDef[] => onlyEnabled(allTracks);
export const tracksOfMood = (mood: Mood): TrackDef[] => tracks().filter((x) => x.mood === mood);
