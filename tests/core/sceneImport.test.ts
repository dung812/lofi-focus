import { describe, expect, it } from 'vitest';
import {
  LIMITS,
  cleanSceneName,
  importedSceneId,
  planSceneImport,
  sceneFromImport,
  type FileInfo,
} from '../../src/core/sceneImport';

const f = (name: string, size = 1000, type = ''): FileInfo => ({ name, size, type });
const full = (stem: string) => [f(`${stem}.webp`), f(`${stem}.1080.mp4`), f(`${stem}.720.mp4`)];
const all = ['day', 'night', 'rain-day', 'rain-night'].flatMap(full);

describe('planSceneImport', () => {
  it('a whole scene (12 files) is accepted with its four variants', () => {
    const p = planSceneImport(all);
    expect(p.ok).toBe(true);
    if (p.ok) {
      expect(p.variants).toEqual(['day', 'night', 'rainDay', 'rainNight']);
      expect(p.files).toHaveLength(12);
      expect(p.files.map((x) => x.key).sort()).toEqual(all.map((x) => x.name).sort());
      expect(p.ignored).toEqual([]);
    }
  });

  it('a variant needs a picture and at least one video; a lone 720p video is enough; extras are ignored', () => {
    const p = planSceneImport([
      f('day.webp'),
      f('day.720.mp4'), // complete (picture + one video)
      f('night.webp'), // incomplete: no video
      f('rain-day.1080.mp4'), // incomplete: no picture
      f('notes.txt'),
      f('IMG_0001.jpg'),
    ]);
    expect(p.ok).toBe(true);
    if (p.ok) {
      expect(p.variants).toEqual(['day']);
      expect(p.files.map((x) => x.key).sort()).toEqual(['day.720.mp4', 'day.webp']);
      expect(p.ignored.join('|')).toContain('notes.txt');
      expect(p.ignored.join('|')).toContain('night.webp');
    }
  });

  it('paths and upper case are read ("Chill/Day.1080.MP4"), the first of two same-named files wins', () => {
    const p = planSceneImport([f('Chill/Day.webp'), f('C:\\x\\DAY.1080.MP4'), f('other/day.webp')]);
    expect(p.ok).toBe(true);
    if (p.ok) {
      expect(p.files.map((x) => [x.index, x.key])).toEqual([
        [0, 'day.webp'],
        [1, 'day.1080.mp4'],
      ]);
      expect(p.ignored).toEqual(['other/day.webp']);
    }
  });

  it('refuses with a reason: nothing recognised, no complete variant, a file or the total too big', () => {
    expect(planSceneImport([])).toEqual({ ok: false, error: 'sceneImport.err.none' });
    expect(planSceneImport([f('a.mp4'), f('b.png')])).toEqual({ ok: false, error: 'sceneImport.err.none' });
    expect(planSceneImport([f('day.webp'), f('night.1080.mp4')])).toEqual({
      ok: false,
      error: 'sceneImport.err.noVariant',
    });
    expect(planSceneImport([f('day.webp'), f('day.1080.mp4', LIMITS.fileBytes + 1)])).toEqual({
      ok: false,
      error: 'sceneImport.err.tooBig',
    });
    const big = 70 * 1024 * 1024; // each file is allowed, four of them together are not
    expect(
      planSceneImport([
        f('day.webp', 10),
        f('day.1080.mp4', big),
        f('day.720.mp4', big),
        f('night.webp', 10),
        f('night.1080.mp4', big),
        f('night.720.mp4', big),
      ]),
    ).toEqual({ ok: false, error: 'sceneImport.err.total' });
  });

  it('wrong file types are not scene files (a "day.webp" that is not an image, an mp4 that is a script)', () => {
    expect(planSceneImport([f('day.webp', 10, 'text/html'), f('day.1080.mp4', 10, 'video/mp4')])).toEqual({
      ok: false,
      error: 'sceneImport.err.noVariant',
    });
    expect(
      planSceneImport([f('day.webp', 10, 'image/webp'), f('day.1080.mp4', 10, 'application/x-msdownload')]),
    ).toEqual({
      ok: false,
      error: 'sceneImport.err.noVariant',
    });
    expect(planSceneImport([f('day.webp', 10, 'image/webp'), f('day.1080.mp4', 10, 'video/mp4')]).ok).toBe(
      true,
    );
  });
});

describe('names and ids', () => {
  it('names are cleaned and limited; an empty one stays empty', () => {
    expect(cleanSceneName('  Chill   Vibes  (classic) ')).toBe('Chill Vibes (classic)');
    expect(cleanSceneName('x'.repeat(100))).toHaveLength(LIMITS.nameChars);
    expect(cleanSceneName('   ')).toBe('');
  });

  it('ids are unique per time and salt, and never collide with the app scenes', () => {
    expect(importedSceneId(1_700_000_000_000)).toMatch(/^imported-[0-9a-z]+$/);
    expect(importedSceneId(5, 2)).not.toBe(importedSceneId(5));
    expect(importedSceneId(5).startsWith('imported-')).toBe(true);
  });
});

describe('sceneFromImport', () => {
  const urls = {
    'day.webp': 'blob:day-p',
    'day.1080.mp4': 'blob:day-hd',
    'night.webp': 'blob:night-p',
    'night.720.mp4': 'blob:night-sd',
    'rain-day.webp': 'blob:rd-p', // no video: not a variant
  };
  const scene = sceneFromImport({ id: 'imported-x', name: 'Mine' }, urls);

  it('builds the variants that have a picture and a video; one quality stands in for the other', () => {
    expect(Object.keys(scene.variants).sort()).toEqual(['day', 'night']);
    expect(scene.variants.day).toEqual({
      src1080: 'blob:day-hd',
      src720: 'blob:day-hd',
      poster: 'blob:day-p',
    });
    expect(scene.variants.night).toEqual({
      src1080: 'blob:night-sd',
      src720: 'blob:night-sd',
      poster: 'blob:night-p',
    });
  });

  it('is marked as imported with its own name, uses the day picture as its thumbnail, and is not a pack scene', () => {
    expect(scene).toMatchObject({
      id: 'imported-x',
      name: 'Mine',
      imported: true,
      pack: 'imported',
      thumb: 'blob:day-p',
    });
  });

  it('falls back to the night picture when there is no day variant', () => {
    const s = sceneFromImport(
      { id: 'i', name: 'N' },
      { 'night.webp': 'blob:n', 'night.1080.mp4': 'blob:nv' },
    );
    expect(s.thumb).toBe('blob:n');
  });
});

describe('one plain video per variant (day.mp4)', () => {
  it('"day.webp + day.mp4" is a complete variant, and it plays on every screen', () => {
    const p = planSceneImport([f('day.webp'), f('day.mp4'), f('night.webp'), f('night.mp4')]);
    expect(p.ok).toBe(true);
    if (p.ok) {
      expect(p.variants).toEqual(['day', 'night']);
      expect(p.files.map((x) => x.key).sort()).toEqual(['day.mp4', 'day.webp', 'night.mp4', 'night.webp']);
    }
    const scene = sceneFromImport({ id: 'i', name: 'N' }, { 'day.webp': 'blob:p', 'day.mp4': 'blob:v' });
    expect(scene.variants.day).toEqual({ src1080: 'blob:v', src720: 'blob:v', poster: 'blob:p' });
  });

  it('a specific quality wins over the plain one for its own screen; 4K files are ignored', () => {
    const scene = sceneFromImport(
      { id: 'i', name: 'N' },
      { 'day.webp': 'blob:p', 'day.mp4': 'blob:any', 'day.1080.mp4': 'blob:hd' },
    );
    expect(scene.variants.day).toEqual({ src1080: 'blob:hd', src720: 'blob:any', poster: 'blob:p' });
    const p = planSceneImport([f('day.webp'), f('day.mp4'), f('day.2160.mp4', 5000)]);
    expect(p.ok).toBe(true);
    if (p.ok) {
      expect(p.files.map((x) => x.key).sort()).toEqual(['day.mp4', 'day.webp']);
      expect(p.ignored).toEqual(['day.2160.mp4']);
    }
  });

  it('the minimum is a picture and a video; a video alone is not a scene', () => {
    expect(planSceneImport([f('day.webp'), f('day.mp4')]).ok).toBe(true);
    expect(planSceneImport([f('day.mp4')])).toEqual({ ok: false, error: 'sceneImport.err.noVariant' });
  });
});
