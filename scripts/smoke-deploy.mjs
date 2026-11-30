#!/usr/bin/env node
/**
 * Smoke test of a deployed Lofi Focus: `node scripts/smoke-deploy.mjs https://your-project.pages.dev`
 *
 * It checks the pages and files, the response headers against public/_headers, a media file with a Range request, that no
 * local-only (lofi.co scene) file is served, and the whole /api/sync round trip with a throw-away code (create, push, pull,
 * erase; the code is erased at the end even when a check fails). Prints PASS / FAIL per check, exits 1 if any failed.
 *
 *   --no-api         skip the sync checks (for example against `vite preview`, which has no /api/sync)
 *   --local-build    the build has the local-only scene on purpose: do not require it to be absent
 *   --headers FILE   the _headers file to compare against (default: public/_headers)
 *
 * Needs Node 22.18+ (it reads the project's TypeScript helpers directly). No other dependency.
 */
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { localOnlyAssets } from '../src/content/publicBuild.ts';
import { headersFor, parseHeadersFile } from '../src/core/headersFile.ts';
import { generateSyncCode } from '../src/core/syncProtocol.ts';

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const base = args.find((a) => /^https?:\/\//.test(a))?.replace(/\/+$/, '');
if (!base) {
  console.error(
    'Usage: node scripts/smoke-deploy.mjs <https://address> [--no-api] [--local-build] [--headers FILE]',
  );
  process.exit(2);
}
const headersFile = option('--headers', new URL('../public/_headers', import.meta.url));
const rules = parseHeadersFile(readFileSync(headersFile, 'utf8'));

let failed = 0;
const results = [];
async function check(name, fn) {
  try {
    const note = await fn();
    // a check may return { warn } to pass with a warning (worth knowing, does not break the app)
    if (note && typeof note === 'object') results.push(['WARN', name, note.warn]);
    else results.push(['PASS', name, note ?? '']);
  } catch (err) {
    failed++;
    results.push(['FAIL', name, err instanceof Error ? err.message : String(err)]);
  }
  const [state, n, detail] = results.at(-1);
  console.log(`${state}  ${n}${detail ? `  (${detail})` : ''}`);
}
const skip = (name, why) => {
  results.push(['SKIP', name, why]);
  console.log(`SKIP  ${name}  (${why})`);
};
const must = (cond, message) => {
  if (!cond) throw new Error(message);
};
const get = (path, init) => fetch(base + path, { redirect: 'manual', ...init });

console.log(`Smoke test of ${base}\n`);

let html = '';
await check('the page loads (200, HTML, the app root and title)', async () => {
  const res = await get('/');
  html = await res.text();
  must(res.status === 200, `status ${res.status}`);
  must(
    (res.headers.get('content-type') ?? '').includes('text/html'),
    `content-type ${res.headers.get('content-type')}`,
  );
  must(html.includes('<title>Lofi Focus</title>') && html.includes('id="app"'), 'not the Lofi Focus page');
});

await check('the first-paint picture named in index.html exists and is an image', async () => {
  const href = /<link[^>]+rel="preload"[^>]+href="([^"]+)"/.exec(html)?.[1];
  must(href, 'no preload link in index.html');
  must(!href.includes('%'), `unresolved placeholder ${href}`);
  const res = await get(href);
  must(
    res.status === 200 && (res.headers.get('content-type') ?? '').startsWith('image/'),
    `${href}: ${res.status}`,
  );
  return href;
});

const script = /<script[^>]+src="([^"]+\.js)"/.exec(html)?.[1];
const samples = [
  '/',
  '/sw.js',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/assets/scenes/lofi-desk/day.720.mp4',
];
if (script) samples.push(script);
for (const path of samples) {
  await check(`headers of ${path} match public/_headers`, async () => {
    const res = await get(path, path.endsWith('.mp4') ? { headers: { Range: 'bytes=0-9' } } : undefined);
    const expected = headersFor(rules, path);
    const wrong = Object.entries(expected)
      .filter(([name, value]) => (res.headers.get(name) ?? '') !== value)
      .map(
        ([name, value]) =>
          `${name}: wanted "${value.slice(0, 60)}", got "${(res.headers.get(name) ?? '(none)').slice(0, 60)}"`,
      );
    must(wrong.length === 0, wrong.join('; '));
    await res.arrayBuffer();
    return `${Object.keys(expected).length} headers`;
  });
}

await check('the web app manifest is valid and its icons load', async () => {
  const m = await (await get('/manifest.webmanifest')).json();
  must(m.name === 'Lofi Focus' && m.display === 'standalone', 'unexpected manifest');
  must(m.icons.length >= 2, 'fewer than two icons');
  for (const icon of m.icons) {
    const res = await get('/' + icon.src.replace(/^\//, ''));
    must(
      res.status === 200 && (res.headers.get('content-type') ?? '').startsWith('image/'),
      `${icon.src}: ${res.status}`,
    );
  }
});

await check('the service worker is served as JavaScript', async () => {
  const res = await get('/sw.js');
  must(
    res.status === 200 && (res.headers.get('content-type') ?? '').includes('javascript'),
    `status ${res.status}`,
  );
  must((await res.text()).includes('sw-media.js'), 'sw.js does not load sw-media.js');
});

await check(
  'a media file answers a Range request with 206 and the right bytes (200 is a warning)',
  async () => {
    const res = await get('/assets/scenes/lofi-desk/day.720.mp4', { headers: { Range: 'bytes=0-99' } });
    if (res.status === 200) {
      await res.arrayBuffer();
      return {
        warn: 'the server ignored Range and sent 200: playback still works (sw-media.js serves ranges from its cache after the first full download), but seeking in a file not yet cached may not',
      };
    }
    must(res.status === 206, `status ${res.status}`);
    must(
      /^bytes 0-99\/\d+$/.test(res.headers.get('content-range') ?? ''),
      `content-range ${res.headers.get('content-range')}`,
    );
    must((await res.arrayBuffer()).byteLength === 100, 'wrong body length');
  },
);

if (flag('--local-build')) skip('no local-only (lofi.co scene) file is served', '--local-build');
else
  await check('no local-only (lofi.co scene) file is served', async () => {
    const files = localOnlyAssets();
    must(files.length > 0, 'the manifest lists no local-only files (is the check still meaningful?)');
    const served = [];
    for (const url of files) {
      const res = await get(url);
      const type = res.headers.get('content-type') ?? '';
      await res.arrayBuffer();
      if (res.status === 200 && !type.includes('text/html')) served.push(url);
    }
    must(served.length === 0, `still served: ${served.join(', ')}`);
    return `${files.length} files checked`;
  });

if (flag('--no-api')) {
  skip('/api/sync', '--no-api');
} else {
  const code = generateSyncCode(randomBytes(19));
  const post = async (body, headers = {}) => {
    const res = await get('/api/sync', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify({ v: 1, code, cursor: 0, changes: {}, ...body }),
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* not JSON */
    }
    return { status: res.status, json, text };
  };

  await check('/api/sync is a function, not the page (GET answers 405)', async () => {
    const res = await get('/api/sync');
    const text = await res.text();
    must(
      res.status === 405,
      `status ${res.status}${text.includes('<!doctype') ? ' (it is the app page: the Function is not deployed)' : ''}`,
    );
  });

  try {
    await check('sync: an unknown code is refused (404 unknown_code)', async () => {
      const r = await post({ mode: 'sync' });
      must(
        r.status === 404 && r.json?.error === 'unknown_code',
        `status ${r.status} ${r.text.slice(0, 80)} (is the D1 database bound as DB and the schema applied?)`,
      );
    });
    await check('sync: create a code, creating it again is refused (409)', async () => {
      const a = await post({ mode: 'create' });
      must(a.status === 200, `create: status ${a.status} ${a.text.slice(0, 120)}`);
      const b = await post({ mode: 'create' });
      must(b.status === 409 && b.json?.error === 'code_exists', `second create: status ${b.status}`);
    });
    let cursor = 0;
    await check('sync: push records, pull them back, nothing new the second time', async () => {
      const task = { id: 'smoke-1', title: 'smoke', updatedAt: 5, deletedAt: null };
      const pushed = await post({
        mode: 'sync',
        changes: { tasks: [task], prefs: [{ id: 'prefs', updatedAt: 9 }] },
      });
      must(pushed.status === 200, `push: status ${pushed.status} ${pushed.text.slice(0, 120)}`);
      const pulled = await post({ mode: 'sync', cursor: 0 });
      must(pulled.json?.changes?.tasks?.[0]?.id === 'smoke-1', 'the pushed task did not come back');
      must(pulled.json?.changes?.prefs?.length === 1, 'the pushed prefs did not come back');
      cursor = pulled.json.cursor;
      must(cursor > 0, 'cursor did not move');
      const again = await post({ mode: 'sync', cursor });
      must(
        Object.keys(again.json?.changes ?? {}).length === 0 && again.json.cursor === cursor,
        'second pull returned something',
      );
    });
    await check('sync: an older edit does not replace a newer one (last write wins)', async () => {
      await post({
        mode: 'sync',
        changes: { tasks: [{ id: 'smoke-1', title: 'older', updatedAt: 3, deletedAt: null }] },
      });
      const r = await post({ mode: 'sync', cursor: 0 });
      must(
        r.json?.changes?.tasks?.[0]?.title === 'smoke',
        `stored title is "${r.json?.changes?.tasks?.[0]?.title}"`,
      );
    });
    await check('sync: bad requests are refused (400), a foreign Origin too (403)', async () => {
      const bad = await post({ mode: 'sync', code: 'not-a-code' });
      must(bad.status === 400, `bad code: status ${bad.status}`);
      const evil = await post({ mode: 'sync' }, { Origin: 'https://evil.example' });
      must(evil.status === 403, `foreign origin: status ${evil.status}`);
    });
  } finally {
    await check('sync: erase removes the code and its data', async () => {
      const gone = await post({ mode: 'erase' });
      must(gone.status === 200, `erase: status ${gone.status} ${gone.text.slice(0, 80)}`);
      const after = await post({ mode: 'sync' });
      must(after.status === 404, `after erase: status ${after.status}`);
    });
  }
}

const passed = results.filter((r) => r[0] === 'PASS').length;
const skipped = results.filter((r) => r[0] === 'SKIP').length;
const warned = results.filter((r) => r[0] === 'WARN').length;
console.log(
  `\n${failed === 0 ? 'ALL GOOD' : 'FAILED'}: ${passed} passed, ${warned} warnings, ${failed} failed, ${skipped} skipped`,
);
process.exit(failed === 0 ? 0 : 1);
