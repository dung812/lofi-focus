import type { SceneDef } from './types';
import { isPublicBuild, onlyEnabled } from './packs.ts';

/** Four time / weather variants of a scene living in `/assets/scenes/<folder>/` (same file names in every scene). */
const variants = (folder: string) => {
  const base = `/assets/scenes/${folder}`;
  const v = (name: string) => ({
    src1080: `${base}/${name}.1080.mp4`,
    src720: `${base}/${name}.720.mp4`,
    poster: `${base}/${name}.webp`,
  });
  return { day: v('day'), night: v('night'), rainDay: v('rain-day'), rainNight: v('rain-night') };
};

/** Original artwork made for this app: in every build, and the scene a new install starts with. */
const publicScenes: SceneDef[] = [
  {
    id: 'lofi-desk',
    pack: 'core',
    kind: 'video',
    nameKey: 'scene.work',
    thumb: '/assets/ui/scene-thumbs/lofi-desk.webp',
    variants: variants('lofi-desk'),
    // Boy ≈ 32 % of the width, monitor ≈ 52 %, cat ≈ 71 %: a portrait crop keeps the monitor, mug and cat.
    focus: { landscape: '50% 50%', portrait: '60% 50%' },
    accent: '#f2a65a',
    suggestedMix: { mood: 'chill', ambience: { 'city-rain': 20 } },
  },
];

/** Scenes of local-only packs (personal use only). They do not exist at all in the public bundle. */
const localScenes: SceneDef[] = [
  {
    id: 'chill-vibes',
    pack: 'lofi-co-scenes',
    kind: 'video',
    nameKey: 'scene.chillVibes',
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
export const DEFAULT_SCENE_ID = 'lofi-desk';
export const hasScene = (id: string): boolean => scenes().some((s) => s.id === id);
