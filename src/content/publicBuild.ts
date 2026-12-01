import type { Pack } from './types';
import { allAmbiences, localAmbiences } from './ambiences.ts';
import { allPacks } from './packs.ts';
import { allScenes } from './scenes.ts';
import { allTracks } from './tracks.ts';

/**
 * Every file a local-only pack owns (scene videos, posters and thumbnails, music, ambience, icons). The public build
 * deletes these from `dist/` and fails if any is left (vite.config.ts). Pure; the packs are a parameter for the tests.
 */
export function localOnlyAssets(packs: readonly Pack[] = allPacks): string[] {
  const local = new Set(packs.filter((p) => p.localOnly).map((p) => p.id));
  const out = new Set<string>();
  for (const s of allScenes) {
    if (!local.has(s.pack)) continue;
    out.add(s.thumb);
    for (const v of Object.values(s.variants)) {
      out.add(v.src1080);
      if (v.src2160) out.add(v.src2160);
      out.add(v.src720);
      out.add(v.poster);
    }
  }
  for (const t of allTracks) if (local.has(t.pack)) out.add(t.src);
  // the lofi.co recordings are listed whether or not this machine uses them: the public build must remove their files
  for (const a of [...allAmbiences, ...localAmbiences()]) {
    if (!local.has(a.pack)) continue;
    if (a.src.startsWith('/')) out.add(a.src); // sounds made by code (`synth:`) are not files
  }
  return [...out].sort();
}
