/** Kiểu dữ liệu của manifest. Mọi asset đi qua manifest; thêm/bớt asset không sửa code giao diện. */

export type PackId = string;

export interface Pack {
  id: PackId;
  /** Tắt pack thì mọi mục thuộc pack tự biến mất khỏi UI (dùng khi thay asset lofi.co). */
  enabled: boolean;
  /** Only in local builds: left out of the public build entirely (not listed, files not deployed). */
  localOnly?: boolean;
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
  /** Optional 3840x2160 file for large, dense screens (see core/videoQuality.ts). */
  src2160?: string;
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
  /** A name shown as it is (an imported scene), instead of the translated `nameKey`. */
  name?: string;
  /** Imported from files on this device (lib/scene/imported.svelte.ts), not part of the app. */
  imported?: boolean;
  thumb: string;
  variants: Partial<Record<VariantKey, VideoVariant>>;
  focus: SceneFocus;
  /** Màu nhấn và theme_color của PWA theo scene. */
  accent: string;
  suggestedMix?: SuggestedMix;
}

export type Mood = 'sleepy' | 'jazz' | 'chill' | 'piano';

export interface TrackLicense {
  /** Short name shown in the UI, e.g. "CC BY 3.0". */
  name: string;
  url: string;
}

export interface TrackDef {
  id: string;
  pack: PackId;
  mood: Mood;
  src: string;
  /** Optional. When missing, the app measures the length from the mp3 itself (see lib/audio/durations.svelte.ts). */
  durationSec?: number;
  /** Số thứ tự trong mood, dùng cho tên hiển thị "Chill 2" khi bài không có tên riêng. */
  index?: number;
  /** Original title from the source, shown as-is (never renamed). Without it the label is "<mood> <index>". */
  title?: string;
  artist?: string;
  /** Required for tracks that are not the owner's own (Creative Commons credit). */
  license?: TrackLicense;
  /** Page of the track at its source. */
  sourceUrl?: string;
  /** Loudness trim in dB so tracks of different masters sound equally loud (keep within about -6…+4). */
  gainDb?: number;
}

export type AmbienceGroup = 'city' | 'cozy' | 'nature' | 'waterWeather';

export interface AmbienceDef {
  id: string;
  pack: PackId;
  group: AmbienceGroup;
  nameKey: string;
  /** A file path (`/assets/ambience/x.mp3`) or a sound made by code (`synth:<id>`, see core/ambienceSynth.ts). */
  src: string;
  /** A Lucide icon name, shown in the mixer (see lib/audio/ambienceIcons.ts). */
  icon: string;
  /** Âm này kéo cảnh sang biến thể mưa (hysteresis: bật ≥10%, tắt <5%, debounce 400 ms). */
  drivesRain?: boolean;
  /** A recording under a licence that asks for credit: shown on the Music and licences page. */
  credit?: { title: string; artist: string; sourceUrl: string; license: TrackLicense };
}
