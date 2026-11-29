import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { allAmbiences, allScenes, allTracks, groups, moods, packs, tracksOfMood } from '../src/content';
import { vi } from '../src/lib/i18n/vi';

const pub = (p: string) => join(__dirname, '../public', p);

describe('content manifests', () => {
  it('mọi file asset được manifest tham chiếu đều tồn tại', () => {
    const missing: string[] = [];
    for (const s of allScenes) {
      for (const p of [
        s.thumb,
        ...Object.values(s.variants).flatMap((v) => [v!.src1080, v!.src720, v!.poster]),
      ])
        if (!existsSync(pub(p))) missing.push(p);
    }
    for (const t of allTracks) if (!existsSync(pub(t.src))) missing.push(t.src);
    for (const a of allAmbiences) for (const p of [a.src, a.icon]) if (!existsSync(pub(p))) missing.push(p);
    expect(missing).toEqual([]);
  });

  it('id duy nhất, mỗi mood có nhạc, mỗi nhóm âm nền có phần tử', () => {
    for (const list of [allScenes, allTracks, allAmbiences])
      expect(new Set(list.map((x) => x.id)).size).toBe(list.length);
    for (const m of moods) expect(tracksOfMood(m).length).toBeGreaterThan(0);
    for (const g of groups) expect(allAmbiences.some((a) => a.group === g)).toBe(true);
    expect(allTracks).toHaveLength(10);
    expect(allAmbiences).toHaveLength(15);
  });

  it('mọi nameKey của scene/âm nền có trong i18n; mọi mục thuộc một pack tồn tại', () => {
    for (const s of allScenes) expect(vi).toHaveProperty(s.nameKey);
    const packIds = new Set(packs.map((p) => p.id));
    for (const x of [...allScenes, ...allTracks, ...allAmbiences]) expect(packIds.has(x.pack)).toBe(true);
  });

  it('suggestedMix chỉ trỏ tới âm nền có thật', () => {
    const ids = new Set(allAmbiences.map((a) => a.id));
    for (const s of allScenes)
      for (const id of Object.keys(s.suggestedMix?.ambience ?? {})) expect(ids.has(id)).toBe(true);
  });
});
