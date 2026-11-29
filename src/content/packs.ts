import type { Pack } from './types';

/**
 * Asset gốc của lofi.co, giữ lại để dùng cá nhân. Khi chia sẻ/public:
 * thêm pack mới có license rõ ràng, rồi đặt `enabled: false` cho pack này (không sửa code nào khác).
 */
export const packs: Pack[] = [
  {
    id: 'lofi-co-legacy',
    enabled: true,
    name: 'lofi.co (dùng cá nhân)',
    license: 'Thuộc lofi.co. Chỉ dùng cá nhân, không phân phối lại.',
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

export const isPackEnabled = (id: string): boolean => packs.some((p) => p.id === id && p.enabled);
export const onlyEnabled = <T extends { pack: string }>(items: T[]): T[] =>
  items.filter((i) => isPackEnabled(i.pack));
