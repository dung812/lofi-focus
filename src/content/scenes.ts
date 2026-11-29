import type { SceneDef } from './types';
import { onlyEnabled } from './packs';

const base = '/assets/scenes/chill-vibes';
const v = (name: string) => ({
  src1080: `${base}/${name}.1080.mp4`,
  src720: `${base}/${name}.720.mp4`,
  poster: `${base}/${name}.webp`,
});

export const allScenes: SceneDef[] = [
  {
    id: 'chill-vibes',
    pack: 'lofi-co-legacy',
    kind: 'video',
    nameKey: 'scene.chillVibes',
    thumb: '/assets/ui/scene-thumbs/chill-vibes.webp',
    variants: { day: v('day'), night: v('night'), rainDay: v('rain-day'), rainNight: v('rain-night') },
    // Nhân vật nằm khoảng 58% chiều ngang, 45% chiều dọc của khung 16:9.
    focus: { landscape: '58% 50%', portrait: '58% 50%' },
    accent: '#ff6b57',
    suggestedMix: { mood: 'chill', ambience: { 'city-rain': 20, fireplace: 15 } },
  },
];

export const scenes = (): SceneDef[] => onlyEnabled(allScenes);
export const getScene = (id: string): SceneDef => scenes().find((s) => s.id === id) ?? scenes()[0]!;
export const DEFAULT_SCENE_ID = 'chill-vibes';
