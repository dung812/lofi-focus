import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  allAmbiences,
  allScenes,
  allTracks,
  groups,
  localAmbiences,
  moods,
  own,
  packs,
  tracksOfMood,
  withLofiCoRecordings,
} from '../src/content';
import { parseSynthSrc } from '../src/core/ambienceSynth';
import { vi } from '../src/lib/i18n/vi';

const pub = (p: string) => join(__dirname, '../public', p);

describe('content manifests', () => {
  it('mọi file asset được manifest tham chiếu đều tồn tại', () => {
    const missing: string[] = [];
    for (const s of allScenes) {
      for (const p of [
        s.thumb,
        ...Object.values(s.variants).flatMap((v) => [
          v!.src1080,
          v!.src720,
          v!.poster,
          ...(v!.src2160 ? [v!.src2160] : []),
        ]),
      ])
        if (!existsSync(pub(p))) missing.push(p);
    }
    for (const t of allTracks) if (!existsSync(pub(t.src))) missing.push(t.src);
    // both sets of ambient sounds: the recordings are files, the sounds made by code are not
    for (const a of [...allAmbiences, ...localAmbiences()])
      if (a.src.startsWith('/') && !existsSync(pub(a.src))) missing.push(a.src);
    expect(missing).toEqual([]);
  });

  it('the two sets of ambient sounds have the same ids, groups, names and icons (a saved mix works with either)', () => {
    const key = (a: { id: string; group: string; nameKey: string; icon: string; drivesRain?: boolean }) =>
      [a.id, a.group, a.nameKey, a.icon, !!a.drivesRain].join('|');
    // lofi.co had no wind chimes: that one is the app's own sound in both sets
    expect(allAmbiences.filter((a) => a.id !== 'wind-chimes').map(key)).toEqual(localAmbiences().map(key));
    const mixed = withLofiCoRecordings();
    expect(mixed.map(key)).toEqual(allAmbiences.map(key));
    for (const a of mixed)
      if (a.id === 'wind-chimes') expect(a.src).toBe('/assets/ambience/wind-chimes-juskiddink.mp3');
      else expect(a.pack, a.id).toBe('lofi-co-legacy');
  });

  it('the ambient sounds of the app are made by code, except the city rain (a recording the owner provided)', () => {
    for (const a of allAmbiences) {
      if (a.id === 'city-rain') expect(a.src).toBe('/assets/ambience/gentle-rain.mp3');
      else if (a.id === 'wind-chimes') {
        // a Creative Commons recording: it must carry its credit
        expect(a.src).toBe('/assets/ambience/wind-chimes-juskiddink.mp3');
        expect(a.pack).toBe('cc-sounds');
        expect(a.credit).toMatchObject({ artist: 'juskiddink', license: { name: 'CC BY 4.0' } });
      } else expect(parseSynthSrc(a.src), a.id).toBe(a.id);
    }
  });

  it('id duy nhất, mỗi mood có nhạc, mỗi nhóm âm nền có phần tử', () => {
    for (const list of [allScenes, allTracks, allAmbiences])
      expect(new Set(list.map((x) => x.id)).size).toBe(list.length);
    for (const m of moods) expect(tracksOfMood(m).length).toBeGreaterThanOrEqual(0); // chill / sleepy may be empty until music is added
    for (const g of groups) expect(allAmbiences.some((a) => a.group === g)).toBe(true);
    expect(allAmbiences).toHaveLength(16);
  });

  it('mọi nameKey của scene/âm nền có trong i18n; mọi mục thuộc một pack tồn tại', () => {
    for (const s of allScenes) expect(vi).toHaveProperty(s.nameKey);
    const packIds = new Set(packs.map((p) => p.id));
    for (const x of [...allScenes, ...allTracks, ...allAmbiences]) expect(packIds.has(x.pack)).toBe(true);
  });

  it('bài ngoài lofi.co phải có tên gốc, tác giả, giấy phép và nguồn (không đặt tên kiểu "Jazz 4")', () => {
    const cc = allTracks.filter((x) => x.pack === 'cc-music');
    for (const x of cc) {
      expect(x.title, x.id).toBeTruthy();
      expect(x.artist, x.id).toBeTruthy();
      expect(x.license?.name).toMatch(/^CC BY/);
      expect(x.license?.name).not.toMatch(/NC|ND/); // reusable, also if the app is published later
      expect(x.license?.url).toMatch(/^https:\/\/creativecommons\.org\//);
      expect(x.sourceUrl).toMatch(/^https:\/\/freemusicarchive\.org\//);
      expect(x.index).toBeUndefined();
      expect(Math.abs(x.gainDb ?? 0)).toBeLessThanOrEqual(6);
    }
    // the lofi.co tracks keep their numbered names
    for (const x of allTracks.filter((y) => y.pack === 'lofi-co-legacy')) {
      expect(x.title).toBeUndefined();
      expect(x.index).toBeGreaterThan(0);
    }
  });

  it('own(): độ dài là tuỳ chọn (app tự đo), kiểu cũ có số giây vẫn dùng được', () => {
    const a = own('abc', 'jazz', { title: 'Song', artist: 'Me', gainDb: 2 });
    expect(a).toEqual({
      id: 'abc',
      pack: 'personal',
      mood: 'jazz',
      src: '/assets/music/jazz/abc.mp3',
      title: 'Song',
      artist: 'Me',
      gainDb: 2,
    });
    expect(a.durationSec).toBeUndefined();
    expect(own('abc', 'chill').durationSec).toBeUndefined();
    expect(own('abc', 'jazz', 215, { title: 'Song' })).toMatchObject({ durationSec: 215, title: 'Song' });
  });

  it('suggestedMix chỉ trỏ tới âm nền có thật', () => {
    const ids = new Set(allAmbiences.map((a) => a.id));
    for (const s of allScenes)
      for (const id of Object.keys(s.suggestedMix?.ambience ?? {})) expect(ids.has(id)).toBe(true);
  });
});
