#!/usr/bin/env node
/**
 * upscale-scene: makes a scene sharp on large screens when its videos are low resolution, with the Real-ESRGAN AI upscaler.
 * Optionally removes small fast objects (falling leaves) from some variants first.
 *
 *   node scripts/upscale-scene.mjs --src <folder> --id <scene-id> --esrgan <path to realesrgan-ncnn-vulkan.exe>
 *        [--model realesr-animevideov3|realesrgan-x4plus] [--suffix .1080] [--denoise 3] [--remake-720]
 *        [--clean day,rain-day] [--only day,night] [--work <temp folder>] [--upscaler esrgan|lanczos] [--out <folder>]
 *
 * The folder holds the four original videos, named like for scripts/import-scene.mjs (day|sang, night|toi, ...), plus
 * `--suffix` when the names carry one (`--suffix .1080` for day.1080.mp4, ...).
 * Models: `realesr-animevideov3` (default; drawn / anime pictures, made for video, x3 from 720p) or `realesrgan-x4plus`
 * (photographs and photoreal renders, x4; every output frame is brought to 3840x2160). Frames go through the AI 30 at a
 * time and are scaled to 3840x2160 right away, so a x4 of a 1080p source never fills the disk.
 * `--denoise <n>`: temporal denoise (ffmpeg hqdn3d, strength n, e.g. 3) before the AI, for heavily compressed sources: the
 * AI would otherwise sharpen compression noise that changes every frame, which shows as shimmer.
 * `--remake-720`: also rebuild the 720p file from the upscaled frames (when the original 720p is poor).
 * The frame rate of the source is kept.
 * Real-ESRGAN: https://github.com/xinntao/Real-ESRGAN/releases (realesrgan-ncnn-vulkan-*-windows.zip, uses the GPU).
 * `--upscaler lanczos` skips the AI (plain resize): only for testing this script.
 *
 * Output in public/assets/scenes/<id>/ (or --out, for a trial run), for each variant:
 *   <variant>.2160.mp4  3840x2160 from the upscaled frames (x264 CRF 18, at most 16 Mbit/s so a 10 s loop stays under the
 *                       25 MiB per file of Cloudflare Pages)
 *   <variant>.1080.mp4  the same frames scaled down to 1920x1080 (lanczos, CRF 16): real detail, not a stretched 720p
 *   <variant>.720.mp4   left as it is (the original stream, from import-scene), except for a cleaned variant (re-encoded
 *                       from the cleaned frames at CRF 14, since the original still has the leaves) and with --remake-720
 *                       (scaled down from the upscaled frames, CRF 18)
 *   <variant>.webp      poster: first frame, 1920x1080
 * Temporary frames (several GB per variant) go to --work (default: the system temp folder) and are deleted per variant.
 *
 * Leaf removal (`--clean`): a pixel that is normally still (rarely differs from the same pixel a few frames away) but differs
 * a lot in one frame is covered by something passing by; it gets the median of frames t-12, -8, -4, +4, +8, +12 (circular:
 * the video loops). Parts of the picture that move all the time (trees, bells, laundry, water, a fan) are never touched.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const list = (name) => (arg(name) ?? '').split(',').filter(Boolean);
const src = arg('--src');
const id = arg('--id');
const upscaler = arg('--upscaler') ?? 'esrgan';
const esrgan = arg('--esrgan');
const clean = new Set(list('--clean'));
const model = arg('--model') ?? 'realesr-animevideov3';
const suffix = arg('--suffix') ?? '';
const denoise = Number(arg('--denoise') ?? 0);
const remake720 = args.includes('--remake-720');
const CHUNK = 30;
const only = new Set(list('--only'));
const work = resolve(arg('--work') ?? join(tmpdir(), 'lofi-upscale'));
if (!src || !id || !/^[a-z0-9-]+$/.test(id) || (upscaler === 'esrgan' && !esrgan)) {
  console.error(
    'Usage: node scripts/upscale-scene.mjs --src <folder> --id <scene-id> --esrgan <realesrgan-ncnn-vulkan.exe> [--clean day] [--only day]',
  );
  process.exit(1);
}
const ffmpeg = process.env.FFMPEG ?? 'ffmpeg';
const ff = (...a) =>
  execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...a], { stdio: 'inherit' });
const mb = (p) => (statSync(p).size / 1048576).toFixed(2) + ' MB';

const NAMES = {
  day: ['day', 'sang'],
  night: ['night', 'toi'],
  'rain-day': ['rain-day', 'sang-mua'],
  'rain-night': ['rain-night', 'toi-mua'],
};
const files = readdirSync(src);
const find = (variant) => {
  const f = files.find((x) => NAMES[variant].some((n) => x.toLowerCase() === `${n}${suffix}.mp4`));
  if (!f) throw new Error(`no video for "${variant}" in ${src}`);
  return join(src, f);
};
/** Frame rate of the first video stream, read from ffmpeg's description of the file. */
const fpsOf = (file) => {
  let text = '';
  try {
    execFileSync(ffmpeg, ['-hide_banner', '-i', file], { stdio: 'pipe' });
  } catch (e) {
    text = String(e.stderr); // `ffmpeg -i` without an output always exits with an error after printing the streams
  }
  const m = /Video: .*?, (\d+(?:\.\d+)?) fps/.exec(text);
  if (!m) throw new Error(`cannot read the frame rate of ${file}`);
  return m[1];
};

/** Upscales every PNG of `from` into `to` at exactly 3840x2160, CHUNK frames at a time. */
async function upscale(from, to) {
  const names = readdirSync(from)
    .filter((f) => f.endsWith('.png'))
    .sort();
  const scale = model === 'realesrgan-x4plus' ? '4' : '3';
  const chunkIn = join(to, '..', 'chunk-in');
  const chunkOut = join(to, '..', 'chunk-out');
  for (let i = 0; i < names.length; i += CHUNK) {
    rmSync(chunkIn, { recursive: true, force: true });
    rmSync(chunkOut, { recursive: true, force: true });
    mkdirSync(chunkIn, { recursive: true });
    mkdirSync(chunkOut, { recursive: true });
    for (const n of names.slice(i, i + CHUNK)) renameSync(join(from, n), join(chunkIn, n));
    execFileSync(esrgan, ['-i', chunkIn, '-o', chunkOut, '-n', model, '-s', scale, '-f', 'png'], {
      stdio: ['ignore', 'ignore', 'inherit'],
      cwd: dirname(esrgan),
    });
    for (const n of names.slice(i, i + CHUNK)) {
      await sharp(join(chunkOut, n))
        .resize(3840, 2160, { kernel: 'lanczos3', fit: 'fill' })
        .png({ compressionLevel: 1 })
        .toFile(join(to, n));
      renameSync(join(chunkIn, n), join(from, n)); // the small frames are still needed for --clean variants' 720p
    }
    console.log(`  ${Math.min(i + CHUNK, names.length)} / ${names.length} frames upscaled`);
  }
  rmSync(chunkIn, { recursive: true, force: true });
  rmSync(chunkOut, { recursive: true, force: true });
}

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
const x264 = (crf, extra = []) => [
  '-c:v', 'libx264', '-preset', 'slow', '-crf', String(crf), '-tune', 'animation', '-pix_fmt', 'yuv420p',
  ...extra, ...COLOUR, '-movflags', '+faststart',
]; // prettier-ignore

/* ------------------------------------------------------------------ leaf removal */

const OFFS = [-12, -8, -4, 4, 8, 12];
const DIFF = 18; // luma difference that counts as "something passed"
const STILL = 14; // a pixel that differs in at most this many frames is a still part of the picture
const GROW = 2; // pixels added around each detected object (its soft edge, motion blur)

async function removeTransients(dir) {
  const names = readdirSync(dir)
    .filter((f) => f.endsWith('.png'))
    .sort();
  const N = names.length;
  const first = await sharp(join(dir, names[0])).metadata();
  const W = first.width;
  const H = first.height;
  const P = W * H;
  const rgb = [];
  const luma = [];
  for (const f of names) {
    const data = await sharp(join(dir, f)).removeAlpha().raw().toBuffer();
    rgb.push(data);
    const l = new Uint8Array(P);
    for (let i = 0; i < P; i++) l[i] = (data[i * 3] * 77 + data[i * 3 + 1] * 150 + data[i * 3 + 2] * 29) >> 8;
    luma.push(l);
  }
  const s = new Uint8Array(7);
  const hits = [];
  const count = new Uint16Array(P);
  for (let t = 0; t < N; t++) {
    const nb = OFFS.map((o) => luma[(t + o + N) % N]);
    const cur = luma[t];
    const m = new Uint8Array(P);
    for (let i = 0; i < P; i++) {
      s[0] = cur[i];
      for (let k = 0; k < 6; k++) s[k + 1] = nb[k][i];
      s.sort();
      if (Math.abs(cur[i] - s[3]) > DIFF) {
        m[i] = 1;
        count[i]++;
      }
    }
    hits.push(m);
  }
  // still pixels, shrunk so the edge of a moving object never counts as still
  const r = GROW + 1;
  const still = new Uint8Array(P);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let ok = 1;
      for (let dy = -r; dy <= r && ok; dy++)
        for (let dx = -r; dx <= r; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < W && yy < H && count[yy * W + xx] > STILL) {
            ok = 0;
            break;
          }
        }
      still[y * W + x] = ok;
    }
  const sr = new Uint8Array(7);
  const sg = new Uint8Array(7);
  const sb = new Uint8Array(7);
  let changed = 0;
  for (let t = 0; t < N; t++) {
    const mask = new Float32Array(P);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (!hits[t][i] || !still[i]) continue;
        for (let dy = -r; dy <= r; dy++)
          for (let dx = -r; dx <= r; dx++) {
            const xx = x + dx;
            const yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
            const a = Math.max(Math.abs(dx), Math.abs(dy)) <= GROW ? 1 : 0.5; // feathered outer ring
            const j = yy * W + xx;
            if (count[j] <= STILL * 2 && a > mask[j]) mask[j] = a;
          }
      }
    const cur = rgb[t];
    const nb = OFFS.map((o) => rgb[(t + o + N) % N]);
    const out = Buffer.from(cur);
    for (let i = 0; i < P; i++) {
      const a = mask[i];
      if (!a) continue;
      changed++;
      const p = i * 3;
      sr[0] = cur[p];
      sg[0] = cur[p + 1];
      sb[0] = cur[p + 2];
      for (let k = 0; k < 6; k++) {
        sr[k + 1] = nb[k][p];
        sg[k + 1] = nb[k][p + 1];
        sb[k + 1] = nb[k][p + 2];
      }
      sr.sort();
      sg.sort();
      sb.sort();
      out[p] = Math.round(cur[p] * (1 - a) + sr[3] * a);
      out[p + 1] = Math.round(cur[p + 1] * (1 - a) + sg[3] * a);
      out[p + 2] = Math.round(cur[p + 2] * (1 - a) + sb[3] * a);
    }
    await sharp(out, { raw: { width: W, height: H, channels: 3 } })
      .png({ compressionLevel: 1 })
      .toFile(join(dir, names[t]));
  }
  return (100 * changed) / (P * N);
}

/* ------------------------------------------------------------------ pipeline */

const outDir = resolve(arg('--out') ?? join(root, 'public', 'assets', 'scenes', id));
mkdirSync(outDir, { recursive: true });

for (const variant of Object.keys(NAMES)) {
  if (only.size && !only.has(variant)) continue;
  const from = find(variant);
  const small = join(work, `${id}-${variant}`, 'src');
  const big = join(work, `${id}-${variant}`, 'big');
  rmSync(join(work, `${id}-${variant}`), { recursive: true, force: true });
  mkdirSync(small, { recursive: true });
  mkdirSync(big, { recursive: true });

  const fps = fpsOf(from);
  ff(
    '-i',
    from,
    '-map',
    '0:v:0',
    ...(denoise > 0 ? ['-vf', `hqdn3d=0:0:${denoise}:${denoise}`] : []),
    join(small, '%04d.png'),
  );
  if (clean.has(variant))
    console.log(
      `${variant}: removed moving specks from ${(await removeTransients(small)).toFixed(3)} % of the pixels`,
    );

  if (upscaler === 'esrgan') {
    await upscale(small, big);
  } else {
    ff('-i', join(small, '%04d.png'), '-vf', 'scale=3840:2160:flags=lanczos', join(big, '%04d.png'));
  }
  const n = readdirSync(big).filter((f) => f.endsWith('.png')).length;
  if (n !== readdirSync(small).filter((f) => f.endsWith('.png')).length)
    throw new Error(`${variant}: only ${n} frames upscaled`);

  const frames = ['-framerate', fps, '-i', join(big, '%04d.png')];
  const uhd = join(outDir, `${variant}.2160.mp4`);
  const hd = join(outDir, `${variant}.1080.mp4`);
  const sd = join(outDir, `${variant}.720.mp4`);
  const poster = join(outDir, `${variant}.webp`);
  ff(
    ...frames,
    '-vf',
    'scale=3840:2160',
    ...x264(18, ['-maxrate', '16M', '-bufsize', '32M', '-level', '5.1']),
    uhd,
  );
  ff(...frames, '-vf', 'scale=1920:1080:flags=lanczos+accurate_rnd', ...x264(16), hd);
  if (remake720) ff(...frames, '-vf', 'scale=1280:720:flags=lanczos+accurate_rnd', ...x264(18), sd);
  else if (clean.has(variant)) ff('-framerate', fps, '-i', join(small, '%04d.png'), ...x264(14), sd);
  await sharp(join(big, '0001.png'))
    .resize(1920, 1080, { kernel: 'lanczos3' })
    .webp({ quality: 80 })
    .toFile(poster);
  console.log(
    `${variant} (${fps} fps): 2160=${mb(uhd)} 1080=${mb(hd)} 720=${mb(sd)}${clean.has(variant) ? ' (cleaned)' : ''}${remake720 ? ' (remade)' : ''} poster=${mb(poster)}`,
  );
  rmSync(join(work, `${id}-${variant}`), { recursive: true, force: true });
}
if (!existsSync(join(outDir, 'day.2160.mp4')))
  console.warn('day.2160.mp4 is missing: run without --only for every variant');
console.log(
  'Done. The scene entry needs `variants(folder, true)` in src/content/scenes.ts to use the 2160p files.',
);
