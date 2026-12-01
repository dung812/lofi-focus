#!/usr/bin/env node
/**
 * import-scene: turns the four videos of a scene the owner designed into the files the app expects, without touching the
 * picture.
 *
 *   node scripts/import-scene.mjs --src <folder> --id <scene-id> [--force]
 *
 * The folder holds four mp4 files named after the variant, in English or Vietnamese:
 *   day | sang,  night | toi,  rain-day | sang-mua,  rain-night | toi-mua
 *
 * Output in public/assets/scenes/<id>/ (commit it; Cloudflare Pages has no ffmpeg):
 *   <variant>.720.mp4   the original video stream, copied bit for bit (no re-encoding); audio dropped (the app plays the
 *                       scene muted), moov atom moved to the front so it starts playing before it is fully downloaded.
 *                       When the source is larger than 720p it is scaled down to 1280 wide at high quality instead.
 *   <variant>.1080.mp4  the original stream copied when the source is already 1080p; otherwise scaled to 1920x1080
 *                       (lanczos) and encoded visually lossless (x264 CRF 16, preset slow). It cannot add detail the
 *                       source does not have: it only spares desktops and tablets the browser's softer upscaling.
 *   <variant>.webp      poster = the first frame at the video's own size (shown before the video plays and in Battery saver)
 * and public/assets/ui/scene-thumbs/<id>.webp (395x222, from the day video) for the scene picker.
 *
 * Needs ffmpeg: on the PATH, or its path in the FFMPEG environment variable. sharp is already a dev dependency.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const force = args.includes('--force');
const src = arg('--src');
const id = arg('--id');
if (!src || !id || !/^[a-z0-9-]+$/.test(id)) {
  console.error('Usage: node scripts/import-scene.mjs --src <folder with 4 mp4> --id <scene-id> [--force]');
  process.exit(1);
}
const ffmpeg = process.env.FFMPEG ?? 'ffmpeg';

const NAMES = {
  day: ['day', 'sang'],
  night: ['night', 'toi'],
  'rain-day': ['rain-day', 'sang-mua'],
  'rain-night': ['rain-night', 'toi-mua'],
};
const files = readdirSync(src);
const find = (variant) => {
  const f = files.find((x) => NAMES[variant].some((n) => x.toLowerCase() === `${n}.mp4`));
  if (!f)
    throw new Error(`no video for "${variant}" in ${src} (expected one of ${NAMES[variant].join(', ')}.mp4)`);
  return join(src, f);
};

const ff = (...a) =>
  execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...a], { stdio: 'inherit' });
/** Width and height of the first video stream, read from ffmpeg's own description of the file. */
const size = (file) => {
  let text = '';
  try {
    execFileSync(ffmpeg, ['-hide_banner', '-i', file], { stdio: 'pipe' });
  } catch (e) {
    text = String(e.stderr); // `ffmpeg -i` without an output always exits with an error after printing the streams
  }
  const m = /Video: .*?, (\d{2,5})x(\d{2,5})/.exec(text);
  if (!m) throw new Error(`cannot read the video size of ${file}`);
  return { w: Number(m[1]), h: Number(m[2]) };
};
const mb = (p) => (statSync(p).size / 1048576).toFixed(2) + ' MB';
const skip = (p) => !force && existsSync(p);

/** Same colour tags as the usual sources (BT.709 primaries, sRGB transfer, BT.601 matrix, limited range). */
const COLOUR = [
  '-color_primaries',
  'bt709',
  '-color_trc',
  'iec61966-2-1',
  '-colorspace',
  'smpte170m',
  '-color_range',
  'tv',
];
const copy = (from, to) =>
  ff('-i', from, '-map', '0:v:0', '-an', '-c:v', 'copy', '-movflags', '+faststart', to);
const scale = (from, to, w, h) =>
  ff(
    '-i', from, '-map', '0:v:0', '-an',
    '-vf', `scale=${w}:${h}:flags=lanczos+accurate_rnd+full_chroma_int`,
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-tune', 'animation', '-pix_fmt', 'yuv420p',
    ...COLOUR, '-movflags', '+faststart', to,
  ); // prettier-ignore

const outDir = join(root, 'public', 'assets', 'scenes', id);
mkdirSync(outDir, { recursive: true });

for (const variant of Object.keys(NAMES)) {
  const from = find(variant);
  const { w, h } = size(from);
  const hd = join(outDir, `${variant}.1080.mp4`);
  const sd = join(outDir, `${variant}.720.mp4`);
  const poster = join(outDir, `${variant}.webp`);
  if (!skip(sd)) {
    if (h <= 720) copy(from, sd);
    else scale(from, sd, 1280, -2);
  }
  if (!skip(hd)) {
    if (h === 1080) copy(from, hd);
    else scale(from, hd, 1920, 1080);
  }
  if (!skip(poster)) {
    const png = join(outDir, `.${variant}.tmp.png`);
    ff('-i', from, '-frames:v', '1', png);
    await sharp(png).webp({ quality: 82 }).toFile(poster);
    rmSync(png);
  }
  console.log(`${variant}: source ${w}x${h}  720=${mb(sd)}  1080=${mb(hd)}  poster=${mb(poster)}`);
}

const thumb = join(root, 'public', 'assets', 'ui', 'scene-thumbs', `${id}.webp`);
if (!skip(thumb)) {
  await sharp(join(outDir, 'day.webp'))
    .resize(395, 222, { fit: 'cover' })
    .webp({ quality: 80 })
    .toFile(thumb);
}
console.log(`thumb: ${mb(thumb)}\nDone. Add the scene to src/content/scenes.ts (folder "${id}").`);
