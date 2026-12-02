import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import Icons from 'unplugin-icons/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath } from 'node:url';
import { existsSync, readFileSync, readdirSync, rmSync, rmdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { localOnlyAssets } from './src/content/publicBuild.ts';
import { allPacks } from './src/content/packs.ts';
import { DEFAULT_SCENE_ID, allScenes } from './src/content/scenes.ts';

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const pkg = JSON.parse(readFileSync(r('./package.json'), 'utf8')) as { version: string };

/**
 * `vite build --mode public`: the build that gets deployed. Files of local-only packs (see src/content/packs.ts, for
 * example the local-only Chill Vibes scene) are deleted from `dist/` right after Vite copies `public/`, before the service worker's
 * precache list is made, and the build fails if one is still there or still mentioned in `sw.js`.
 */
/** Every page, script, style, manifest and JSON file under `dir` (the media are binary and skipped). */
function textFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const file = join(dir, name);
    if (statSync(file).isDirectory()) out.push(...textFiles(file));
    else if (/\.(html|js|css|json|webmanifest|svg|txt)$/.test(name)) out.push(file);
  }
  return out;
}

/** The first thing the page asks for is the default scene's night picture (the LCP image): put its real path in index.html. */
function defaultPosterPreload(): Plugin {
  const poster = allScenes.find((s) => s.id === DEFAULT_SCENE_ID)!.variants.night!.poster;
  return {
    name: 'default-scene-poster-preload',
    transformIndexHtml: (html) => html.replaceAll('%DEFAULT_POSTER%', poster),
  };
}

function publicBuildGuard(): Plugin[] {
  let outDir = '';
  const assets = localOnlyAssets();
  const prune = (dir: string, stop: string) => {
    // remove folders that became empty (stop at the output folder)
    while (dir !== stop && existsSync(dir) && readdirSync(dir).length === 0) {
      rmdirSync(dir);
      dir = dirname(dir);
    }
  };
  return [
    {
      name: 'public-build-strip-local-only',
      apply: 'build',
      configResolved(c) {
        outDir = resolve(c.root, c.build.outDir);
      },
      closeBundle: {
        order: 'pre',
        handler() {
          for (const url of assets) {
            const file = join(outDir, url);
            rmSync(file, { force: true });
            prune(dirname(file), outDir);
          }
        },
      },
    },
    {
      name: 'public-build-verify',
      apply: 'build',
      configResolved(c) {
        outDir = resolve(c.root, c.build.outDir);
      },
      closeBundle: {
        order: 'post',
        handler() {
          // 1. the files are gone, 2. no text file (page, scripts, styles, manifest, service worker) names them or their pack
          const text = textFiles(outDir)
            .map((f) => readFileSync(f, 'utf8'))
            .join('\n');
          const packIds = allPacks.filter((p) => p.localOnly).map((p) => p.id);
          const left = [
            ...assets.filter((url) => existsSync(join(outDir, url)) || text.includes(url)),
            ...assets.filter((url) => text.includes(url.slice(1))),
            ...packIds.filter((id) => text.includes(id)),
          ];
          if (left.length > 0)
            throw new Error(
              `public build still contains local-only files or names:\n  ${[...new Set(left)].join('\n  ')}`,
            );
          console.log(`public build: ${assets.length} local-only files kept out of dist/`);
        },
      },
    },
  ];
}

export default defineConfig(({ mode }) => ({
  define: {
    __PUBLIC_BUILD__: JSON.stringify(mode === 'public'),
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_DATE__: JSON.stringify(new Date().toISOString().slice(0, 10)),
  },
  resolve: {
    alias: { $lib: r('./src/lib'), $core: r('./src/core'), $content: r('./src/content') },
  },
  plugins: [
    defaultPosterPreload(),
    ...(mode === 'public' ? publicBuildGuard() : []),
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
}));
