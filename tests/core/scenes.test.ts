import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SCENE_ID,
  localAmbiences,
  allPacks,
  allScenes,
  allTracks,
  moods,
  getScene,
  hasScene,
  isLocalOnlyPack,
  scenes,
  visiblePacks,
} from '../../src/content';
import { localOnlyAssets } from '../../src/content/publicBuild';
import { vi } from '../../src/lib/i18n/vi';
import { en } from '../../src/lib/i18n/en';
import { DEFAULT_SETTINGS, parseSettings } from '../../src/core/settingsStorage';

const onDisk = (url: string) => existsSync(new URL(`../../public${url}`, import.meta.url));
const sceneFiles = (id: string) => {
  const s = allScenes.find((x) => x.id === id)!;
  return [
    s.thumb,
    ...Object.values(s.variants).flatMap((v) => [
      v.src1080,
      v.src720,
      v.poster,
      ...(v.src2160 ? [v.src2160] : []),
    ]),
  ];
};

describe('scene manifest', () => {
  it('the first scene is the default (the new Chill Vibes), original artwork, and not tied to lofi.co', () => {
    expect(DEFAULT_SCENE_ID).toBe('chill-porch');
    expect(allScenes[0]!.id).toBe(DEFAULT_SCENE_ID);
    expect(allScenes[0]!.pack).toBe('core');
    expect(isLocalOnlyPack('core')).toBe(false);
    expect(scenes().map((s) => s.id)).toEqual(['chill-porch', 'lofi-desk', 'desk-work', 'chill-vibes']);
  });

  it('the public scenes are original artwork; the two Chill Vibes have different names', () => {
    for (const id of ['chill-porch', 'lofi-desk', 'desk-work'])
      expect(allScenes.find((s) => s.id === id)!.pack).toBe('core');
    // named after the place, in the chosen language (Dung, 2026-12-02)
    expect([vi['scene.chill'], vi['scene.work'], vi['scene.deskWork']]).toEqual([
      'Hiên nhà quê',
      'Gác xép',
      'Thư phòng',
    ]);
    expect([en['scene.chill'], en['scene.work'], en['scene.deskWork']]).toEqual([
      'Country Porch',
      'Cozy Loft',
      'Garden Study',
    ]);
    expect(vi['scene.chillVibesLofiCo']).not.toBe(vi['scene.chill']);
  });

  it('the lofi.co scene stays, in a local-only pack', () => {
    const lofi = allScenes.find((s) => s.id === 'chill-vibes')!;
    expect(lofi.pack).toBe('lofi-co-scenes');
    expect(isLocalOnlyPack(lofi.pack)).toBe(true);
  });

  it('every scene has all four variants, a name in both languages and files that exist', () => {
    for (const s of allScenes) {
      expect(Object.keys(s.variants).sort(), s.id).toEqual(['day', 'night', 'rainDay', 'rainNight']);
      expect(vi[s.nameKey as keyof typeof vi], s.id).toBeTruthy();
      for (const url of sceneFiles(s.id)) expect(onDisk(url), url).toBe(true);
    }
  });

  it('scene ids are unique and an unknown id falls back to the default scene', () => {
    expect(new Set(allScenes.map((s) => s.id)).size).toBe(allScenes.length);
    expect(getScene('does-not-exist').id).toBe(DEFAULT_SCENE_ID);
    expect(hasScene('lofi-desk')).toBe(true);
    expect(hasScene('chill-porch')).toBe(true);
    expect(hasScene('does-not-exist')).toBe(false);
  });

  it('the scene and its mix are separate: a scene only suggests a first-run mix', () => {
    expect(getScene('lofi-desk').suggestedMix).toEqual({ mood: 'chill', ambience: { 'city-rain': 20 } });
    expect(getScene('chill-porch').suggestedMix).toEqual({
      mood: 'chill',
      ambience: { 'city-rain': 20, 'wind-chimes': 15 },
    });
  });
});

describe('public build', () => {
  it('drops the local-only packs and keeps the rest', () => {
    const publicIds = visiblePacks(allPacks, true).map((p) => p.id);
    expect(publicIds).not.toContain('lofi-co-scenes');
    expect(publicIds).not.toContain('lofi-co-legacy');
    expect(publicIds.sort()).toEqual(['cc-music', 'cc-sounds', 'core', 'own-sounds', 'personal']);
    expect(visiblePacks(allPacks, false).map((p) => p.id)).toEqual(
      expect.arrayContaining(['lofi-co-scenes', 'lofi-co-legacy']),
    );
    expect(publicIds.length).toBe(allPacks.length - 2);
  });

  it('everything from lofi.co is local-only: its scene and all of its ambient sounds', () => {
    expect(localAmbiences().length).toBe(15);
    for (const a of localAmbiences()) expect(isLocalOnlyPack(a.pack), a.id).toBe(true);
    for (const t of allTracks) expect(isLocalOnlyPack(t.pack), t.id).toBe(false); // no lofi.co track is left
    expect(isLocalOnlyPack('lofi-co-scenes')).toBe(true);
  });

  it('the public build still has music for every mood, and a default scene that is not local-only', () => {
    for (const mood of moods)
      expect(
        allTracks.filter((t) => t.mood === mood && !isLocalOnlyPack(t.pack)).length,
        mood,
      ).toBeGreaterThan(0);
    expect(isLocalOnlyPack(allScenes.find((x) => x.id === DEFAULT_SCENE_ID)!.pack)).toBe(false);
  });

  it('lists exactly the lofi.co files as local-only (the scene and the 15 recordings), never the original scenes', () => {
    const local = localOnlyAssets();
    const recordings = localAmbiences().map((a) => a.src);
    expect(local.sort()).toEqual([...sceneFiles('chill-vibes'), ...recordings].sort());
    expect(local).toHaveLength(13 + 15); // 13 scene files, 15 recordings (the sounds of the app are code, not files)
    for (const id of ['lofi-desk', 'chill-porch', 'desk-work']) {
      expect(local.some((u) => u.includes(id))).toBe(false);
      for (const url of sceneFiles(id)) expect(local).not.toContain(url);
    }
  });

  it('with no local-only pack nothing is stripped; marking another pack local-only strips its files', () => {
    expect(localOnlyAssets(allPacks.map((p) => ({ ...p, localOnly: false })))).toEqual([]);
    const withMusic = allPacks.map((p) => (p.id === 'cc-music' ? { ...p, localOnly: true } : p));
    expect(localOnlyAssets(withMusic).some((u) => u.startsWith('/assets/music/'))).toBe(true);
  });
});

describe('chosen scene setting', () => {
  it('is empty (= default) unless saved, and old settings read as default', () => {
    expect(DEFAULT_SETTINGS.sceneId).toBe('');
    expect(parseSettings({ v: 3 }).sceneId).toBe('');
    expect(parseSettings(null).sceneId).toBe('');
    expect(parseSettings({ sceneId: 'chill-vibes' }).sceneId).toBe('chill-vibes');
    expect(parseSettings({ sceneId: 42 }).sceneId).toBe('');
    expect(parseSettings({ sceneId: 'x'.repeat(200) }).sceneId).toBe('');
  });
});
