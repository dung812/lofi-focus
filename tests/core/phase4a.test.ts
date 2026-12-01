import { describe, expect, it } from 'vitest';
import {
  cleanPresetName,
  newPreset,
  normalizePresetMix,
  parsePresetRec,
  renamePreset,
  restorePreset,
  sameMix,
  softDeletePreset,
  type PresetMix,
} from '../../src/core/presets';
import {
  SHARE_MAX_LENGTH,
  decodeShare,
  encodeShare,
  extractShareCode,
  shareHash,
} from '../../src/core/presetShare';
import {
  buildOfflinePlan,
  cachedPaths,
  formatBytes,
  offlineStatus,
  percent,
  totalBytes,
} from '../../src/core/offlinePlan';
import {
  applyBackupPlan,
  buildBackup,
  emptyBackup,
  isBackupNoop,
  parseBackup,
  planBackupImport,
  reviveOverTombstones,
  type BackupData,
} from '../../src/core/backup';
import type { MixCatalog } from '../../src/core/mixStorage';
import { videoQuality, videoSrc } from '../../src/core/videoQuality';
import { DB_VERSION, STORES, storesToCreate } from '../../src/lib/data/schema';

const catalog: MixCatalog = {
  moods: ['chill', 'jazz', 'sleepy'],
  trackMood: {},
  ambienceIds: new Set(['city-rain', 'fireplace', 'wind']),
};
const fallback: PresetMix = {
  timeOfDay: 'night',
  mood: 'chill',
  master: 70,
  music: 60,
  shuffle: true,
  repeat: false,
  ambience: {},
};
const mix: PresetMix = {
  timeOfDay: 'day',
  mood: 'jazz',
  master: 55,
  music: 80,
  shuffle: false,
  repeat: true,
  ambience: { 'city-rain': 30, fireplace: 12 },
};

describe('presets', () => {
  it('names are cleaned and limited; an empty name makes no preset', () => {
    expect(cleanPresetName('  Mưa   chiều  ')).toBe('Mưa chiều');
    expect(cleanPresetName('x'.repeat(100))).toHaveLength(40);
    expect(newPreset('   ', mix, 1, 'id')).toBeNull();
    const p = newPreset(' Cà phê ', mix, 5, 'p1')!;
    expect(p).toMatchObject({ id: 'p1', name: 'Cà phê', createdAt: 5, updatedAt: 5, deletedAt: null, mix });
  });

  it('a preset keeps its own copy of the mix', () => {
    const source = { ...mix, ambience: { ...mix.ambience } };
    const p = newPreset('A', source, 1, 'p')!;
    source.ambience['city-rain'] = 99;
    expect(p.mix.ambience['city-rain']).toBe(30);
  });

  it('rename stamps updatedAt; an empty or unchanged name is a no-op; delete is a tombstone that can be undone', () => {
    const p = newPreset('A', mix, 1, 'p')!;
    expect(renamePreset(p, 'B', 9)).toMatchObject({ name: 'B', updatedAt: 9 });
    expect(renamePreset(p, '   ', 9)).toBe(p);
    expect(renamePreset(p, 'A', 9)).toBe(p);
    const gone = softDeletePreset(p, 7);
    expect(gone).toMatchObject({ deletedAt: 7, updatedAt: 7 });
    expect(restorePreset(gone, 8)).toMatchObject({ deletedAt: null, updatedAt: 8 });
  });

  it('normalizePresetMix drops unknown ids, clamps numbers and falls back per field', () => {
    const out = normalizePresetMix(
      {
        timeOfDay: 'dusk',
        mood: 'polka',
        master: 250,
        music: 'loud',
        shuffle: 'yes',
        ambience: { ghost: 50, wind: 500, fireplace: 0 },
      },
      catalog,
      fallback,
    );
    expect(out).toEqual({ ...fallback, master: 100, ambience: { wind: 100 } });
    for (const junk of [null, undefined, 5, 'x', []])
      expect(normalizePresetMix(junk, catalog, fallback)).toEqual(fallback);
  });

  it('sameMix ignores zero levels', () => {
    expect(sameMix(mix, { ...mix, ambience: { ...mix.ambience, wind: 0 } })).toBe(true);
    expect(sameMix(mix, { ...mix, master: 56 })).toBe(false);
    expect(sameMix(mix, { ...mix, ambience: { 'city-rain': 31, fireplace: 12 } })).toBe(false);
  });

  it('parsePresetRec accepts a stored record and rejects broken ones', () => {
    const rec = { id: 'a', name: 'Mưa', mix, createdAt: 1, updatedAt: 2, deletedAt: null };
    expect(parsePresetRec(rec, catalog, fallback)).toEqual(rec);
    expect(parsePresetRec({ ...rec, name: '  ' }, catalog, fallback)).toBeNull();
    expect(parsePresetRec({ ...rec, id: '' }, catalog, fallback)).toBeNull();
    expect(parsePresetRec({ ...rec, updatedAt: 'x' }, catalog, fallback)).toBeNull();
    expect(parsePresetRec({ ...rec, deletedAt: 'x' }, catalog, fallback)).toBeNull();
    expect(parsePresetRec({ ...rec, mix: 'garbage' }, catalog, fallback)?.mix).toEqual(fallback);
  });
});

describe('share link', () => {
  it('round-trips a mix and is URL safe', () => {
    const code = encodeShare(mix);
    expect(code).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(code.length).toBeLessThan(300);
    expect(decodeShare(code, catalog, fallback)).toEqual(mix);
  });

  it('carries no track, no names and no ids outside the catalog', () => {
    const json = JSON.stringify(
      JSON.parse(
        atob(
          encodeShare(mix).replace(/-/g, '+').replace(/_/g, '/') +
            '=='.slice(0, (4 - (encodeShare(mix).length % 4)) % 4),
        ),
      ),
    );
    expect(json).not.toMatch(/track|name|http/i);
  });

  it('hostile or broken input never throws and gives null', () => {
    const bad = [
      '',
      'not base64 !!',
      'abc',
      '%%%%',
      'e30', // {}  (no version)
      btoa('null').replace(/=+$/, ''),
      btoa('[1,2]').replace(/=+$/, ''),
      btoa('{"v":2}').replace(/=+$/, ''), // unknown version
      'A'.repeat(SHARE_MAX_LENGTH + 1),
      btoa('ÿþý').replace(/=+$/, ''), // not valid UTF-8
    ];
    for (const code of bad) expect(decodeShare(code, catalog, fallback), code.slice(0, 20)).toBeNull();
  });

  it('values from a link are validated like lofi.mix', () => {
    const hostile = btoa(
      JSON.stringify({
        v: 1,
        d: 'x',
        m: 'polka',
        a: 9999,
        u: -4,
        s: 5,
        b: { ghost: 90, wind: 1e9, fireplace: 'a' },
        extra: '<script>',
      }),
    )
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    expect(decodeShare(hostile, catalog, fallback)).toEqual({
      ...fallback,
      master: 100,
      music: 0,
      ambience: { wind: 100 },
    });
  });

  it('extracts the code from a hash', () => {
    expect(extractShareCode('#mix=abc_-9')).toBe('abc_-9');
    expect(extractShareCode('#x=1&mix=abc')).toBe('abc');
    expect(extractShareCode('#mix=')).toBeNull();
    expect(extractShareCode('#other')).toBeNull();
    expect(extractShareCode('')).toBeNull();
    expect(shareHash('xyz')).toBe('#mix=xyz');
  });
});

describe('offline plan', () => {
  const src = {
    musicSrcs: ['/assets/music/a.mp3', '/assets/music/b.mp3', '/assets/music/a.mp3'],
    ambienceSrcs: ['/assets/ambience/r.mp3'],
    videos: [
      { src1080: '/v/day.1080.mp4', src720: '/v/day.720.mp4' },
      { src1080: '/v/night.1080.mp4', src720: '/v/night.720.mp4' },
    ],
  };

  it('lists each file once, and only the video quality this device plays', () => {
    const desktop = buildOfflinePlan(src, '1080');
    expect(desktop.map((f) => f.url)).toEqual([
      '/assets/music/a.mp3',
      '/assets/music/b.mp3',
      '/assets/ambience/r.mp3',
      '/v/day.1080.mp4',
      '/v/night.1080.mp4',
    ]);
    expect(
      buildOfflinePlan(src, '720')
        .filter((f) => f.kind === 'video')
        .map((f) => f.url),
    ).toEqual(['/v/day.720.mp4', '/v/night.720.mp4']);
    expect(buildOfflinePlan({ musicSrcs: [], ambienceSrcs: [], videos: [] }, '1080')).toEqual([]);
  });

  it('status: what is cached, what is missing, resumable (cached files are skipped)', () => {
    const plan = buildOfflinePlan(src, '1080');
    const none = offlineStatus(plan, new Set());
    expect(none).toMatchObject({ total: 5, cached: 0, complete: false });
    const some = offlineStatus(plan, new Set(['/assets/music/a.mp3', '/v/day.1080.mp4', '/unrelated.js']));
    expect(some).toMatchObject({ total: 5, cached: 2, complete: false });
    expect(some.missing.map((f) => f.url)).toEqual([
      '/assets/music/b.mp3',
      '/assets/ambience/r.mp3',
      '/v/night.1080.mp4',
    ]);
    expect(offlineStatus(plan, new Set(plan.map((f) => f.url))).complete).toBe(true);
    expect(offlineStatus([], new Set()).complete).toBe(false); // nothing planned is not "complete"
  });

  it('sizes and formatting', () => {
    const plan = buildOfflinePlan(src, '1080');
    expect(
      totalBytes(
        plan,
        new Map([
          ['/assets/music/a.mp3', 1000],
          ['/v/day.1080.mp4', 500],
        ]),
      ),
    ).toBe(1500);
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB');
    expect(formatBytes(3.5 * 1024 ** 3)).toBe('3.5 GB');
    expect(formatBytes(Number.NaN)).toBe('0 B');
    expect(percent(1, 4)).toBe(25);
    expect(percent(9, 4)).toBe(100);
    expect(percent(1, 0)).toBe(0);
  });

  it('cache keys become site paths', () => {
    expect(
      [
        ...cachedPaths(['http://localhost:4173/assets/x.mp3', '/assets/y.mp3', 'https://a.b/c/d.mp4?x=1']),
      ].sort(),
    ).toEqual(['/assets/x.mp3', '/assets/y.mp3', '/c/d.mp4']);
  });
});

describe('offline plan: sounds made by code', () => {
  it('are not files, so they are not in the plan', () => {
    const plan = buildOfflinePlan(
      {
        musicSrcs: ['/m.mp3'],
        ambienceSrcs: ['synth:city-rain', '/assets/ambience/wind.mp3', 'synth:fan'],
        videos: [],
      },
      '1080',
    );
    expect(plan.map((f) => [f.kind, f.url])).toEqual([
      ['music', '/m.mp3'],
      ['ambience', '/assets/ambience/wind.mp3'],
    ]);
  });
});

describe('offline plan: file names with spaces', () => {
  it('uses the encoded path, the form the cache keys have, so such a file counts as cached', () => {
    const plan = buildOfflinePlan(
      { musicSrcs: ['/assets/music/chill/Nom Tunes-It s a Good Night.mp3'], ambienceSrcs: [], videos: [] },
      '1080',
    );
    expect(plan.map((f) => f.url)).toEqual(['/assets/music/chill/Nom%20Tunes-It%20s%20a%20Good%20Night.mp3']);
    const cached = cachedPaths([
      'http://localhost:4173/assets/music/chill/Nom%20Tunes-It%20s%20a%20Good%20Night.mp3',
    ]);
    expect(offlineStatus(plan, cached).complete).toBe(true);
    // written already encoded or with spaces: the same file, listed once
    const twice = buildOfflinePlan(
      { musicSrcs: ['/a b.mp3', '/a%20b.mp3'], ambienceSrcs: [], videos: [] },
      '1080',
    );
    expect(twice).toHaveLength(1);
  });
});

describe('IndexedDB schema migrations', () => {
  it('migrations only add stores: v1 gets presets and scenes, v2 gets scenes, a fresh database everything, v3 nothing', () => {
    expect(DB_VERSION).toBe(3);
    const v1 = ['tasks', 'tags', 'items', 'checks', 'sessions'];
    expect(storesToCreate(v1).map((s) => s.name)).toEqual(['presets', 'scenes']);
    expect(storesToCreate([...v1, 'presets']).map((s) => s.name)).toEqual(['scenes']);
    expect(storesToCreate([]).map((s) => s.name)).toEqual(STORES.map((s) => s.name));
    expect(storesToCreate([...v1, 'presets', 'scenes'])).toEqual([]);
  });

  it('the v1 stores are unchanged (migrations never rewrite)', () => {
    const v1 = STORES.filter((s) => s.since === 1);
    expect(v1.map((s) => [s.name, s.keyPath])).toEqual([
      ['tasks', 'id'],
      ['tags', 'id'],
      ['items', 'id'],
      ['checks', 'key'],
      ['sessions', 'id'],
    ]);
  });
});

describe('presets in backups', () => {
  const rec = (id: string, name: string, updatedAt: number, deletedAt: number | null = null) => ({
    ...newPreset(name, mix, updatedAt, id)!,
    updatedAt,
    deletedAt,
  });
  const data = (presets: ReturnType<typeof rec>[]): BackupData => ({ ...emptyBackup(), presets });

  it('round-trips through the file and counts only live presets', () => {
    const file = buildBackup(data([rec('a', 'Mưa', 5), rec('b', 'Cũ', 6, 9)]), 100);
    expect(file.counts.presets).toBe(1);
    const parsed = parseBackup(JSON.stringify(file));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.presets.map((p) => [p.id, p.name, p.deletedAt])).toEqual([
        ['a', 'Mưa', null],
        ['b', 'Cũ', 9],
      ]);
      expect(parsed.data.presets[0]!.mix).toEqual(mix);
    }
  });

  it('a Phase 3 file without presets still imports (no presets, nothing dropped)', () => {
    const old = JSON.parse(JSON.stringify(buildBackup(emptyBackup(), 1))) as Record<string, unknown>;
    delete old.presets;
    delete (old.counts as Record<string, unknown>).presets;
    const parsed = parseBackup(JSON.stringify(old));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.data.presets).toEqual([]);
  });

  it('malformed presets are dropped and counted, hostile mixes are clamped', () => {
    const file = JSON.parse(JSON.stringify(buildBackup(data([rec('a', 'Mưa', 5)]), 1)));
    file.presets.push({ id: '', name: 'x' }, 'junk', {
      ...file.presets[0],
      id: 'c',
      mix: { master: 9999, mood: '<b>' },
    });
    const parsed = parseBackup(JSON.stringify(file));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.dropped).toBeGreaterThanOrEqual(2);
      const c = parsed.data.presets.find((p) => p.id === 'c');
      expect(c?.mix.master).toBeLessThanOrEqual(100);
    }
  });

  it('merge: newer wins, ties keep local, new ones are added, a newer deletion is not undone', () => {
    const local = data([rec('a', 'Local', 10), rec('b', 'Giữ', 10), rec('d', 'Đã xóa', 20, 20)]);
    const incoming = data([
      rec('a', 'Mới hơn', 11),
      rec('b', 'Bằng nhau', 10),
      rec('c', 'Thêm', 1),
      rec('d', 'Đã xóa', 15),
    ]);
    const plan = planBackupImport(local, incoming);
    expect(plan.summary.presetsAdded).toBe(1);
    expect(plan.summary.presetsUpdated).toBe(1);
    const result = applyBackupPlan(local, plan).presets;
    expect(result.find((p) => p.id === 'a')!.name).toBe('Mới hơn');
    expect(result.find((p) => p.id === 'b')!.name).toBe('Giữ');
    expect(result.find((p) => p.id === 'c')).toBeDefined();
    expect(result.find((p) => p.id === 'd')!.deletedAt).toBe(20);
  });

  it('"restore deleted" revives a preset over a local tombstone', () => {
    const local = data([rec('d', 'Đã xóa', 20, 20)]);
    const revived = reviveOverTombstones(local, data([rec('d', 'Đã xóa', 15)]), 50);
    const plan = planBackupImport(local, revived);
    expect(plan.summary.presetsUpdated).toBe(1);
    const d = applyBackupPlan(local, plan).presets[0]!;
    expect(d.deletedAt).toBeNull();
    expect(d.updatedAt).toBeGreaterThanOrEqual(50);
    expect(isBackupNoop(planBackupImport(applyBackupPlan(local, plan), revived))).toBe(true);
  });
});

describe('video quality: which file a device plays', () => {
  const files = { src720: '/a.720.mp4', src1080: '/a.1080.mp4', src2160: '/a.2160.mp4' };

  it('phones always play 720p, whatever their pixel density', () => {
    expect(videoQuality('phone', 412, 891, 3.5)).toBe('720');
    expect(videoQuality('phone', 891, 412, 3.5)).toBe('720');
  });

  it('a 1080p screen plays 1080p; a 4K screen, a 1440p screen at 150 % and the MatePad play 2160p', () => {
    expect(videoQuality('desktop', 1920, 1080, 1)).toBe('1080');
    expect(videoQuality('desktop', 1440, 900, 1)).toBe('1080'); // covers 1600 px across
    expect(videoQuality('desktop', 1912, 1007, 2)).toBe('2160'); // Dung's 4K monitor at 200 %
    expect(videoQuality('desktop', 1707, 960, 1.5)).toBe('2160'); // 2560 x 1440 at 150 %
    expect(videoQuality('tablet', 1100, 733, 2)).toBe('2160'); // MatePad 11.5 (2200 x 1440)
    expect(videoQuality('tablet', 800, 1280, 1)).toBe('2160'); // portrait: the 16:9 video is 2276 px wide to cover it
    expect(videoQuality('desktop', 1920, 1080, 0)).toBe('1080'); // a missing ratio counts as 1
  });

  it('a scene without a 2160p file falls back to 1080p', () => {
    expect(videoSrc(files, '2160')).toBe('/a.2160.mp4');
    expect(videoSrc({ src720: '/b.720.mp4', src1080: '/b.1080.mp4' }, '2160')).toBe('/b.1080.mp4');
    expect(videoSrc(files, '1080')).toBe('/a.1080.mp4');
    expect(videoSrc(files, '720')).toBe('/a.720.mp4');
  });

  it('the offline pack takes the same file the device plays', () => {
    const src = {
      musicSrcs: [],
      ambienceSrcs: [],
      videos: [files, { src720: '/b.720.mp4', src1080: '/b.1080.mp4' }],
    };
    expect(buildOfflinePlan(src, '2160').map((f) => f.url)).toEqual(['/a.2160.mp4', '/b.1080.mp4']);
    expect(buildOfflinePlan(src, '720').map((f) => f.url)).toEqual(['/a.720.mp4', '/b.720.mp4']);
  });
});
