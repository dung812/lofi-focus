/** Kiểu dữ liệu của manifest. Mọi asset đi qua manifest; thêm/bớt asset không sửa code giao diện. */

export type PackId = string;

export interface Pack {
  id: PackId;
  /** Tắt pack thì mọi mục thuộc pack tự biến mất khỏi UI (dùng khi thay asset lofi.co). */
  enabled: boolean;
  name: string;
  /** Ghi chú license / nguồn gốc, hiển thị ở trang Credits sau này. */
  license: string;
}

export type TimeOfDay = 'day' | 'night';
export type VariantKey = 'day' | 'night' | 'rainDay' | 'rainNight';

export interface VideoVariant {
  /** Bản 1080p cho desktop và tablet; bản 720p cho điện thoại. */
  src1080: string;
  src720: string;
  poster: string;
}

/** Điểm lấy nét khi cắt video 16:9 vào khung có tỉ lệ khác (object-position). */
export interface SceneFocus {
  landscape: string;
  portrait: string;
}

export interface SuggestedMix {
  mood: Mood;
  ambience: Record<string, number>;
}

export interface SceneDef {
  id: string;
  pack: PackId;
  /** 'video' = các biến thể là file mp4; 'svg' = scene vẽ bằng code (dùng cho Café/Desk sau này). */
  kind: 'video' | 'svg';
  nameKey: string;
  thumb: string;
  variants: Partial<Record<VariantKey, VideoVariant>>;
  focus: SceneFocus;
  /** Màu nhấn và theme_color của PWA theo scene. */
  accent: string;
  suggestedMix?: SuggestedMix;
}

export type Mood = 'sleepy' | 'jazz' | 'chill';

export interface TrackDef {
  id: string;
  pack: PackId;
  mood: Mood;
  src: string;
  durationSec: number;
  /** Số thứ tự trong mood, dùng cho tên hiển thị "Chill 2". */
  index: number;
}

export type AmbienceGroup = 'city' | 'cozy' | 'nature' | 'waterWeather';

export interface AmbienceDef {
  id: string;
  pack: PackId;
  group: AmbienceGroup;
  nameKey: string;
  src: string;
  icon: string;
  /** Âm này kéo cảnh sang biến thể mưa (hysteresis: bật ≥10%, tắt <5%, debounce 400 ms). */
  drivesRain?: boolean;
}
