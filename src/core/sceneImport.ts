/**
 * Importing a scene from files on the device ("Nhập cảnh từ tệp"). Pure: it decides which of the chosen files are scene files,
 * checks them, and turns the stored files into a scene definition. Reading the files, storing them and making the object URLs
 * is in lib/scene/imported.svelte.ts.
 *
 * A scene is four variants (day, night, rain day, rain night), each a poster picture and a video (1080p and / or 720p), named
 * the way every scene of the app is: `day.webp`, `day.1080.mp4`, `day.720.mp4`, `night.…`, `rain-day.…`, `rain-night.…`. The
 * files stay on this device (in the browser's storage): nothing is uploaded and nothing is synced.
 */
import type { SceneDef, VariantKey, VideoVariant } from '../content/types';

/** variant key → the file name stem */
export const VARIANT_STEMS: Record<VariantKey, string> = {
  day: 'day',
  night: 'night',
  rainDay: 'rain-day',
  rainNight: 'rain-night',
};
const VARIANT_ORDER: VariantKey[] = ['day', 'night', 'rainDay', 'rainNight'];

/** One file, as much as the planner needs to know. */
export interface FileInfo {
  name: string;
  size: number;
  type: string;
}

export const LIMITS = {
  /** one file */
  fileBytes: 80 * 1024 * 1024,
  /** all the files of a scene */
  totalBytes: 250 * 1024 * 1024,
  nameChars: 40,
} as const;

export type ImportErrorKey =
  'sceneImport.err.none' | 'sceneImport.err.noVariant' | 'sceneImport.err.tooBig' | 'sceneImport.err.total';

export type ImportPlan =
  | {
      ok: true;
      /** the files to keep: `index` into the chosen list, `key` the canonical name they are stored under */
      files: { index: number; key: string }[];
      /** the variants that are complete (a picture and at least one video) */
      variants: VariantKey[];
      /** names that were not scene files (or belong to an incomplete variant) */
      ignored: string[];
    }
  | { ok: false; error: ImportErrorKey };

const FILE = /^(day|night|rain-day|rain-night)\.(1080\.mp4|720\.mp4|mp4|webp)$/i;

const typeOk = (key: string, type: string) =>
  type === '' || (key.endsWith('.mp4') ? type === 'video/mp4' : type === 'image/webp');

/** Which of the chosen files make a scene. Never throws. */
export function planSceneImport(files: readonly FileInfo[]): ImportPlan {
  const found = new Map<string, number>(); // canonical key → index (the first of two files with the same name wins)
  const ignored: string[] = [];
  files.forEach((f, i) => {
    const base = f.name.split(/[\\/]/).pop() ?? f.name;
    const m = FILE.exec(base);
    const key = m ? `${m[1]!.toLowerCase()}.${m[2]!.toLowerCase()}` : '';
    if (key && typeOk(key, f.type) && !found.has(key)) found.set(key, i);
    else ignored.push(f.name);
  });
  if (found.size === 0) return { ok: false, error: 'sceneImport.err.none' };

  const variants: VariantKey[] = [];
  const keep: { index: number; key: string }[] = [];
  for (const v of VARIANT_ORDER) {
    const stem = VARIANT_STEMS[v];
    const poster = found.has(`${stem}.webp`);
    const videos = [`${stem}.1080.mp4`, `${stem}.720.mp4`, `${stem}.mp4`].filter((k) => found.has(k));
    if (!poster || videos.length === 0) {
      for (const k of [`${stem}.webp`, `${stem}.1080.mp4`, `${stem}.720.mp4`, `${stem}.mp4`])
        if (found.has(k)) ignored.push(k);
      continue;
    }
    variants.push(v);
    for (const k of [`${stem}.webp`, ...videos]) keep.push({ index: found.get(k)!, key: k });
  }
  if (variants.length === 0) return { ok: false, error: 'sceneImport.err.noVariant' };
  if (keep.some((k) => files[k.index]!.size > LIMITS.fileBytes))
    return { ok: false, error: 'sceneImport.err.tooBig' };
  if (keep.reduce((n, k) => n + files[k.index]!.size, 0) > LIMITS.totalBytes)
    return { ok: false, error: 'sceneImport.err.total' };
  return { ok: true, files: keep, variants, ignored };
}

/** A name as shown in the picker: trimmed, spaces collapsed, at most 40 characters ('' when nothing is left). */
export function cleanSceneName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, LIMITS.nameChars).trim();
}

export const importedSceneId = (now: number, salt = 0): string =>
  `imported-${now.toString(36)}${salt ? `-${salt}` : ''}`;

/** What is saved in the browser for one imported scene (`B` is `Blob` in the app). */
export interface ImportedSceneRec<B = unknown> {
  id: string;
  name: string;
  createdAt: number;
  /** canonical file name → the file */
  files: Record<string, B>;
}

/**
 * The scene definition for a saved scene; `urls` maps each canonical file name to a URL the page can load (an object URL).
 * A variant with only one video quality uses it for both; a scene without rain variants simply stays dry.
 */
export function sceneFromImport(rec: { id: string; name: string }, urls: Record<string, string>): SceneDef {
  const variants: SceneDef['variants'] = {};
  for (const v of VARIANT_ORDER) {
    const stem = VARIANT_STEMS[v];
    const poster = urls[`${stem}.webp`];
    const plain = urls[`${stem}.mp4`]; // one video for every screen
    const hd = urls[`${stem}.1080.mp4`] ?? plain;
    const sd = urls[`${stem}.720.mp4`] ?? plain;
    if (!poster || !(hd || sd)) continue;
    const variant: VideoVariant = { src1080: (hd ?? sd)!, src720: (sd ?? hd)!, poster };
    variants[v] = variant;
  }
  const first = variants.day ?? variants.night ?? Object.values(variants)[0];
  return {
    id: rec.id,
    pack: 'imported',
    kind: 'video',
    nameKey: '',
    name: rec.name,
    imported: true,
    thumb: first?.poster ?? '',
    variants,
    focus: { landscape: '50% 50%', portrait: '50% 50%' },
    accent: '#f2a65a',
  };
}
