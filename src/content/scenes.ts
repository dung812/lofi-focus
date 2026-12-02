import type { SceneDef } from './types';
import { isPublicBuild, onlyEnabled } from './packs.ts';

/**
 * Four time / weather variants of a scene living in `/assets/scenes/<folder>/` (same file names in every scene). `uhd`: the
 * scene also has `<variant>.2160.mp4` files for large screens.
 */
const variants = (folder: string, uhd = false) => {
  const base = `/assets/scenes/${folder}`;
  const v = (name: string) => ({
    src1080: `${base}/${name}.1080.mp4`,
    src720: `${base}/${name}.720.mp4`,
    ...(uhd ? { src2160: `${base}/${name}.2160.mp4` } : {}),
    poster: `${base}/${name}.webp`,
  });
  return { day: v('day'), night: v('night'), rainDay: v('rain-day'), rainNight: v('rain-night') };
};

/** Original artwork made for this app, in every build. The first one is the scene a new install starts with. */
const publicScenes: SceneDef[] = [
  {
    id: 'chill-porch',
    pack: 'core',
    kind: 'video',
    nameKey: 'scene.chill',
    thumb: '/assets/ui/scene-thumbs/chill-porch.webp',
    // 720p: the originals (day without the falling leaves); 1080p and 2160p: AI upscale (scripts/upscale-scene.mjs)
    variants: variants('chill-porch', true),
    // A porch in the countryside: corgi ≈ 62 % of the width, wind bell ≈ 78 %, garden on the left. A portrait crop keeps
    // the corgi, the fan and the cat.
    focus: { landscape: '50% 50%', portrait: '64% 50%' },
    accent: '#f39a4a',
    suggestedMix: { mood: 'chill', ambience: { 'city-rain': 20, 'wind-chimes': 15 } },
  },
  {
    id: 'lofi-desk',
    pack: 'core',
    kind: 'video',
    nameKey: 'scene.work',
    thumb: '/assets/ui/scene-thumbs/lofi-desk.webp',
    // Christmas loft bedroom (Veo, 720p source, 2026-12-02). Boy ≈ 40 % of the width, laptop ≈ 55 %, mug ≈ 63 %, cat on the
    // balcony ≈ 80 % (day and night only): a portrait crop keeps the boy's head, the laptop and the mug.
    variants: variants('lofi-desk'),
    focus: { landscape: '50% 50%', portrait: '52% 50%' },
    accent: '#f2a65a',
    suggestedMix: { mood: 'chill', ambience: { 'city-rain': 20 } },
  },
  {
    id: 'desk-work',
    pack: 'core',
    kind: 'video',
    nameKey: 'scene.deskWork',
    thumb: '/assets/ui/scene-thumbs/desk-work.webp',
    // photoreal render, 1080p source; the 2160p tier comes from scripts/upscale-scene.mjs --model realesrgan-x4plus
    variants: variants('desk-work'),
    // A study with a glass wall onto a garden: lamp ≈ 35 % of the width, laptop ≈ 48 %, cup ≈ 57 %, fireplace on the right.
    // A portrait crop keeps the desk.
    focus: { landscape: '50% 50%', portrait: '46% 50%' },
    accent: '#e0a15a',
    suggestedMix: { mood: 'chill', ambience: { 'city-rain': 20, fireplace: 15 } },
  },
];

/** Scenes of local-only packs (personal use only). They do not exist at all in the public bundle. */
const localScenes: SceneDef[] = [
  {
    id: 'chill-vibes',
    pack: 'lofi-co-scenes',
    kind: 'video',
    nameKey: 'scene.chillVibesLofiCo',
    thumb: '/assets/ui/scene-thumbs/chill-vibes.webp',
    variants: /* @__PURE__ */ variants('chill-vibes'),
    // Nhân vật nằm khoảng 58% chiều ngang, 45% chiều dọc của khung 16:9.
    focus: { landscape: '58% 50%', portrait: '58% 50%' },
    accent: '#ff6b57',
    suggestedMix: { mood: 'chill', ambience: { 'city-rain': 20, fireplace: 15 } },
  },
];

/** The list order is the order in the scene picker; the first one is the default. */
export const allScenes: SceneDef[] = [...publicScenes, ...(isPublicBuild ? [] : localScenes)];

export const scenes = (): SceneDef[] => onlyEnabled(allScenes);
export const getScene = (id: string): SceneDef => scenes().find((s) => s.id === id) ?? scenes()[0]!;
export const DEFAULT_SCENE_ID = 'chill-porch';
export const hasScene = (id: string): boolean => scenes().some((s) => s.id === id);
