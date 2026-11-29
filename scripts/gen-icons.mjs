// Sinh icon PWA từ public/favicon.svg: 192, 512, maskable 512 (có vùng an toàn) và apple-touch-icon 180.
import sharp from 'sharp';
import { readFile, mkdir } from 'node:fs/promises';

const svg = await readFile('public/favicon.svg');
await mkdir('public/icons', { recursive: true });

const plain = (size) => sharp(svg, { density: 384 }).resize(size, size).png();
await plain(192).toFile('public/icons/icon-192.png');
await plain(512).toFile('public/icons/icon-512.png');
await plain(180).toFile('public/apple-touch-icon.png');

// Maskable: nội dung nằm trong 80% giữa (vùng an toàn), nền phủ kín để Android cắt tròn/vuông bo tùy ý.
const inner = await sharp(svg, { density: 384 }).resize(410, 410).png().toBuffer();
await sharp({ create: { width: 512, height: 512, channels: 4, background: '#14121c' } })
  .composite([{ input: inner, gravity: 'center' }])
  .png()
  .toFile('public/icons/icon-maskable-512.png');
console.log('icons ok');
