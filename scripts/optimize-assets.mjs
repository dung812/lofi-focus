#!/usr/bin/env node
/**
 * optimize-assets: đưa asset gốc của lofi.co (thư mục `assests/` của source cũ) vào public/assets
 * với tên chuẩn. Chạy lại bao nhiêu lần cũng được (bỏ qua file đã có, dùng --force để làm lại).
 *
 *   node scripts/optimize-assets.mjs --src ../lofi-main/assests [--force]
 *
 * Cần: ffmpeg + ffprobe trong PATH. sharp đã có trong devDependencies.
 * Đầu ra (commit vào git để Cloudflare Pages không cần ffmpeg lúc build):
 *   public/assets/scenes/chill-vibes/{day,night,rain-day,rain-night}.{1080,720}.mp4 + .webp (poster)
 *   public/assets/music/*.mp3, public/assets/ambience/*.mp3
 *   public/assets/ui/scene-thumbs/*.webp, public/assets/ui/ambience-icons/*.svg
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, copyFileSync, statSync, rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const force = args.includes('--force');
const srcIdx = args.indexOf('--src');
const src = resolve(
  srcIdx >= 0 ? args[srcIdx + 1] : (process.env.LOFI_ASSETS_SRC ?? join(root, 'assets-src')),
);
const out = join(root, 'public', 'assets');

if (!existsSync(src)) {
  console.error(
    `Không thấy thư mục asset gốc: ${src}\nDùng: node scripts/optimize-assets.mjs --src <đường dẫn tới thư mục assests>`,
  );
  process.exit(1);
}

const mb = (p) => (statSync(p).size / 1048576).toFixed(2) + ' MB';
const ensure = (d) => mkdirSync(d, { recursive: true });
const skip = (p) => !force && existsSync(p);
const ff = (...a) =>
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...a], { stdio: 'inherit' });

// ---------- Scene videos ----------
const SCENE = 'chill-vibes';
const sceneDir = join(out, 'scenes', SCENE);
ensure(sceneDir);
const files = readdirSync(src);
const pick = (re) => {
  const f = files.find((x) => re.test(x));
  if (!f) throw new Error(`Không tìm thấy video khớp ${re}`);
  return join(src, f);
};
const variants = {
  day: pick(/Day-Christmas.*\.mp4$/i),
  night: pick(/STARRY NIGHT.*\.mp4$/i),
  'rain-day': pick(/RAINY DAY.*\.mp4$/i),
  'rain-night': pick(/RAINY NIGHT.*\.mp4$/i),
};

for (const [name, file] of Object.entries(variants)) {
  const hd = join(sceneDir, `${name}.1080.mp4`);
  const sd = join(sceneDir, `${name}.720.mp4`);
  const poster = join(sceneDir, `${name}.webp`);
  if (!skip(hd)) {
    // 1080p: bản gốc đã nhẹ (0,4–1 Mbps) nên chỉ remux, bỏ audio, faststart để phát sớm.
    ff('-i', file, '-an', '-c:v', 'copy', '-movflags', '+faststart', hd);
  }
  if (!skip(sd)) {
    ff(
      '-i',
      file,
      '-an',
      '-vf',
      'scale=1280:-2',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '26',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      sd,
    );
  }
  if (!skip(poster)) {
    const png = join(sceneDir, `.${name}.tmp.png`);
    ff('-i', file, '-frames:v', '1', '-vf', 'scale=1280:-2', png);
    await sharp(png).webp({ quality: 78 }).toFile(poster);
    rmSync(png);
  }
  console.log(`scene ${name}: 1080=${mb(hd)} 720=${mb(sd)} poster=${mb(poster)}`);
}

// ---------- Music (giữ nguyên mp3; chỉ đổi tên chuẩn) ----------
const musicOut = join(out, 'music');
ensure(musicOut);
for (const f of readdirSync(join(src, 'mainmusic')).filter((x) => x.endsWith('.mp3'))) {
  const to = join(musicOut, f.toLowerCase());
  if (!skip(to)) copyFileSync(join(src, 'mainmusic', f), to);
}
console.log(`music: ${readdirSync(musicOut).length} file`);

// ---------- Ambience: đổi tên theo id trong manifest ----------
const ambMap = {
  'city_traffic.mp3': 'city-traffic.mp3',
  'rain_city.mp3': 'city-rain.mp3',
  'fireplace.mp3': 'fireplace.mp3',
  'campfire.mp3': 'campfire.mp3',
  'forest_night.mp3': 'forest.mp3',
  'rain_forest.mp3': 'forest-rain.mp3',
  'waves.mp3': 'waves.mp3',
  'fan.mp3': 'fan.mp3',
  'summer_storm.mp3': 'summer-storm.mp3',
  'river.mp3': 'river.mp3',
  'birds.mp3': 'birds.mp3',
  'people_talk_inside.mp3': 'people-talking.mp3',
  'wind.mp3': 'wind.mp3',
  'ocean.mp3': 'ocean.mp3',
  'snow.mp3': 'blizzard.mp3',
};
const ambOut = join(out, 'ambience');
ensure(ambOut);
for (const [from, to] of Object.entries(ambMap)) {
  const dst = join(ambOut, to);
  if (!skip(dst)) copyFileSync(join(src, 'effect', from), dst);
}
console.log(`ambience: ${readdirSync(ambOut).length} file`);

// ---------- Icon âm nền (SVG gốc, nhỏ) ----------
const iconMap = {
  'traffic.svg': 'city-traffic.svg',
  'rain.svg': 'city-rain.svg',
  'fire1.svg': 'fireplace.svg',
  'fire2.svg': 'campfire.svg',
  'forest.svg': 'forest.svg',
  'wave.svg': 'waves.svg',
  'fan.svg': 'fan.svg',
  'storm.svg': 'summer-storm.svg',
  'river.svg': 'river.svg',
  'bird.svg': 'birds.svg',
  'people.svg': 'people-talking.svg',
  'wind.svg': 'wind.svg',
  'blizzard.svg': 'blizzard.svg',
};
const iconOut = join(out, 'ui', 'ambience-icons');
ensure(iconOut);
for (const [from, to] of Object.entries(iconMap)) {
  const dst = join(iconOut, to);
  if (!skip(dst)) copyFileSync(join(src, 'thumb-icon', from), dst);
}

// ---------- Thumbnail scene (dùng cho scene picker, mờ + nhãn "Sắp có" với scene chưa có asset) ----------
const thumbOut = join(out, 'ui', 'scene-thumbs');
ensure(thumbOut);
const thumbs = readdirSync(join(src, 'modifier')).filter((x) => x.endsWith('.png'));
const thumbName = (f) =>
  f.startsWith('chill')
    ? 'chill-vibes'
    : f.startsWith('cafe')
      ? 'cafe'
      : f.startsWith('forest')
        ? 'forest-house'
        : f.startsWith('lofi_desk')
          ? 'desk'
          : f.startsWith('ocean')
            ? 'ocean'
            : f.startsWith('van')
              ? 'van'
              : null;
for (const f of thumbs) {
  const n = thumbName(f);
  // Bản đầu chỉ có Chill Vibes; thumbnail Café, Desk... để dành cho phần cải tiến sau (--all-thumbs).
  if (!n || (n !== 'chill-vibes' && !args.includes('--all-thumbs'))) continue;
  const dst = join(thumbOut, `${n}.webp`);
  if (!skip(dst))
    await sharp(join(src, 'modifier', f))
      .webp({ quality: 80 })
      .toFile(dst);
}
console.log(`thumbs: ${readdirSync(thumbOut).length} file`);
console.log('Xong. Tổng dung lượng public/assets:');
execFileSync('du', ['-sh', out], { stdio: 'inherit' });
