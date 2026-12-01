/**
 * Which file of a scene video a device plays. Pure: the viewport numbers are parameters.
 *
 * - Phones play 720p (battery and mobile data), whatever their pixel density.
 * - Elsewhere: the video covers the screen (`object-fit: cover`, 16:9), so the number of device pixels it has to fill across
 *   is `max(width, height * 16 / 9) * devicePixelRatio`. When that is above about 2200 (a 4K monitor, a 1440p monitor at
 *   150 %, a tablet like the MatePad 11.5 at 2200 x 1440) and the scene has a 2160p file, that file is used: a 1080p video
 *   would be stretched to twice its size or more and look soft. Otherwise 1080p.
 */
export type VideoQuality = '720' | '1080' | '2160';

export interface VideoFiles {
  src720: string;
  src1080: string;
  /** Only for scenes that have one (made with scripts/import-scene.mjs --uhd). */
  src2160?: string;
}

/** Device pixels above which a 1080p video looks soft (1080p itself is 1920 across; a little stretch is fine). */
export const UHD_MIN_DEVICE_PX = 2200;

export function videoQuality(
  layout: 'phone' | 'tablet' | 'desktop',
  width: number,
  height: number,
  dpr: number,
): VideoQuality {
  if (layout === 'phone') return '720';
  const across = Math.max(width, (height * 16) / 9) * Math.max(1, dpr || 1);
  return across > UHD_MIN_DEVICE_PX ? '2160' : '1080';
}

/** The file for a quality; a scene without a 2160p file falls back to 1080p. */
export function videoSrc(files: VideoFiles, quality: VideoQuality): string {
  if (quality === '720') return files.src720;
  if (quality === '2160') return files.src2160 ?? files.src1080;
  return files.src1080;
}
