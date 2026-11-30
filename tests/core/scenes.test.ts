import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SCENE_ID,
  allPacks,
  allScenes,
  getScene,
  hasScene,
  isLocalOnlyPack,
  scenes,
  visiblePacks,
} from '../../src/content';
import { localOnlyAssets } from '../../src/content/publicBuild';
import { vi } from '../../src/lib/i18n/vi';
import { DEFAULT_SETTINGS, parseSettings } from '../../src/core/settingsStorage';

const onDisk = (url: string) => existsSync(new URL(`../../public${url}`, import.meta.url));
const sceneFiles = (id: string) => {
  const s = allScenes.find((x) => x.id === id)!;
  return [s.thumb, ...Object.values(s.variants).flatMap((v) => [v.src1080, v.src720, v.poster])];
};

describe('scene manifest', () => {
  it('the first scene is the default, original artwork, and not tied to lofi.co', () => {
    expect(DEFAULT_SCENE_ID).toBe('lofi-desk');
    expect(allScenes[0]!.id).toBe(DEFAULT_SCENE_ID);
    expect(allScenes[0]!.pack).toBe('core');
    expect(isLocalOnlyPack('core')).toBe(false);
    expect(scenes()[0]!.id).toBe('lofi-desk');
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
    expect(hasScene('does-not-exist')).toBe(false);
  });

  it('the scene and its mix are separate: a scene only suggests a first-run mix', () => {
    expect(getScene('lofi-desk').suggestedMix).toEqual({ mood: 'chill', ambience: { 'city-rain': 20 } });
  });
});

describe('public build', () => {
  it('drops the local-only packs and keeps the rest', () => {
    const publicIds = visiblePacks(allPacks, true).map((p) => p.id);
    expect(publicIds).not.toContain('lofi-co-scenes');
    expect(publicIds).toContain('core');
    expect(visiblePacks(allPacks, false).map((p) => p.id)).toContain('lofi-co-scenes');
    expect(publicIds.length).toBe(allPacks.length - 1);
  });

  it('lists exactly the files of the lofi.co scene as local-only (13 files), never the new scene', () => {
    const local = localOnlyAssets();
    expect(local).toHaveLength(13);
    expect(local.sort()).toEqual([...sceneFiles('chill-vibes')].sort());
    expect(local.some((u) => u.includes('lofi-desk'))).toBe(false);
    for (const url of sceneFiles('lofi-desk')) expect(local).not.toContain(url);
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
