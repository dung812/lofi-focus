import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import Icons from 'unplugin-icons/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const pkg = JSON.parse(readFileSync(r('./package.json'), 'utf8')) as { version: string };

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_DATE__: JSON.stringify(new Date().toISOString().slice(0, 10)),
  },
  resolve: {
    alias: { $lib: r('./src/lib'), $core: r('./src/core'), $content: r('./src/content') },
  },
  plugins: [
    svelte(),
    Icons({ compiler: 'svelte', scale: 1 }),
    VitePWA({
      registerType: 'prompt', // không bao giờ tự reload khi đang trong phiên focus
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Lofi Focus',
        short_name: 'Lofi Focus',
        description: 'Nhạc lofi, âm thanh nền và pomodoro trong một màn hình.',
        lang: 'vi',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any', // tablet 3:2 dùng được cả dọc lẫn ngang
        background_color: '#14121c',
        theme_color: '#14121c',
        categories: ['productivity', 'music'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Precache: app shell + fonts + posters. Video / music / ambience are NOT precached (47 MB): public/sw-media.js
        // caches them on first use (Range-aware, see the comment there). Phase 4 adds an explicit offline pack.
        globPatterns: [
          '**/*.{js,css,html,svg,woff2}',
          'icons/*.png',
          'assets/scenes/**/*.webp',
          'assets/ui/**/*',
        ],
        globIgnores: ['sw-media.js', 'sw-notify.js'],
        importScripts: ['sw-media.js', 'sw-notify.js'],
        clientsClaim: true, // first visit: the fresh service worker takes control at once, so media caches from the start
        navigateFallback: '/index.html',
        // the sync endpoint is a server function, never the app shell
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
      },
      devOptions: { enabled: false },
    }),
  ],
  build: { target: 'es2022', sourcemap: false },
  server: { host: true },
  preview: { host: true },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts', 'src/**/*.test.ts'],
    exclude: ['tests/e2e/**', 'node_modules/**'],
  },
});
