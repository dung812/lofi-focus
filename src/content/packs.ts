import type { Pack } from './types';

/**
 * Is this the public build (`vite build --mode public`, see vite.config.ts)? The flag is replaced at build time; without
 * it (dev server, tests, the normal local build) every pack is available. The `typeof` guard keeps this file loadable in
 * plain Node (Playwright specs import the manifests).
 */
declare const __PUBLIC_BUILD__: boolean;
export const isPublicBuild: boolean = typeof __PUBLIC_BUILD__ !== 'undefined' && __PUBLIC_BUILD__;

/**
 * Every pack, including the local-only ones. A pack marked `localOnly` exists only in local builds: in the public build
 * it is not listed, and its files are not copied to `dist/` (so they are never deployed). Packs are the single switch:
 * moving an asset between "local" and "public" means changing its `pack`, nothing else.
 */
const publicPacks: Pack[] = [
  {
    id: 'core',
    enabled: true,
    name: 'Cảnh gốc của app',
    license: 'Hình ảnh gốc, do chủ app tạo cho app này (AI hỗ trợ). Dùng được cả bản local lẫn bản public.',
  },
  {
    id: 'own-sounds',
    enabled: true,
    name: 'Âm nền do chủ app cung cấp',
    license:
      'Bản ghi tiếng mưa do chủ app cung cấp (cắt từ video "Gentle Rain"); chủ app chịu trách nhiệm về giấy phép của bản ghi này.',
  },
  {
    id: 'cc-sounds',
    enabled: true,
    name: 'Âm nền Creative Commons',
    license:
      'Bản ghi âm có tác giả và giấy phép riêng (xem danh sách ở trên). Đã cắt thành vòng lặp và chỉnh âm lượng cho app.',
  },
  {
    id: 'personal',
    enabled: true,
    name: 'Nhạc cá nhân',
    license:
      'Nhạc do chủ app tự thêm vào src/content/tracks.ts (myTracks); tự chịu trách nhiệm về bản quyền.',
  },
  {
    id: 'cc-music',
    enabled: true,
    name: 'Nhạc Creative Commons',
    license: 'Mỗi bài có tác giả và giấy phép riêng (CC BY / CC BY-SA), xem trường license của từng bài.',
  },
];

/** Local-only packs: they do not exist at all in the public bundle (neither their entries nor their names). */
const localPacks: Pack[] = [
  {
    id: 'lofi-co-legacy',
    enabled: true,
    localOnly: true,
    name: 'lofi.co: âm nền (chỉ bản local)',
    license: 'Thuộc lofi.co. Chỉ dùng cá nhân trên máy này, không có trong bản public.',
  },
  {
    id: 'lofi-co-scenes',
    enabled: true,
    localOnly: true,
    name: 'lofi.co: cảnh (chỉ bản local)',
    license: 'Thuộc lofi.co. Chỉ dùng cá nhân trên máy này, không có trong bản public.',
  },
];

export const allPacks: Pack[] = [...publicPacks, ...(isPublicBuild ? [] : localPacks)];

/** The packs of this build: in the public build the local-only ones are gone entirely. */
export const visiblePacks = (all: readonly Pack[], publicBuild: boolean): Pack[] =>
  all.filter((p) => !(p.localOnly && publicBuild));

export const packs: Pack[] = visiblePacks(allPacks, isPublicBuild);

export const isPackEnabled = (id: string): boolean => packs.some((p) => p.id === id && p.enabled);
export const isLocalOnlyPack = (id: string): boolean => allPacks.some((p) => p.id === id && p.localOnly);
export const onlyEnabled = <T extends { pack: string }>(items: T[]): T[] =>
  items.filter((i) => isPackEnabled(i.pack));
