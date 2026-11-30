import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { headersFor, matchesPattern, parseHeadersFile } from '../../src/core/headersFile';

const file = readFileSync(new URL('../../public/_headers', import.meta.url), 'utf8');
const rules = parseHeadersFile(file);

describe('_headers parser (the Cloudflare Pages rules)', () => {
  it('reads patterns, headers and comments', () => {
    const r = parseHeadersFile('# note\n/a/*\n  X-One: 1\n  Y: a: b\n\n/b\n  X-Two: 2\n');
    expect(r).toEqual([
      {
        pattern: '/a/*',
        headers: [
          ['X-One', '1'],
          ['Y', 'a: b'],
        ],
      },
      { pattern: '/b', headers: [['X-Two', '2']] },
    ]);
    expect(() => parseHeadersFile('  Orphan: header')).toThrow();
  });

  it('matches splats, placeholders and exact paths only where Pages would', () => {
    expect(matchesPattern('/*', '/anything/at/all.js')).toBe(true);
    expect(matchesPattern('/*', '/')).toBe(true);
    expect(matchesPattern('/assets/music/*', '/assets/music/chill/a b.mp3')).toBe(true);
    expect(matchesPattern('/assets/music/*', '/assets/index-abc.js')).toBe(false);
    expect(matchesPattern('/', '/')).toBe(true);
    expect(matchesPattern('/', '/index.html')).toBe(false);
    expect(matchesPattern('/sw.js', '/sw.js')).toBe(true);
    expect(matchesPattern('/sw.js', '/swxjs')).toBe(false); // the dot is a dot
    expect(matchesPattern('/u/:id/p', '/u/42/p')).toBe(true);
    expect(matchesPattern('/u/:id/p', '/u/42/x/p')).toBe(false);
  });

  it('joins a header that two matching rules both set, like Pages', () => {
    const r = parseHeadersFile('/*\n  X-A: one\n/x\n  X-A: two\n');
    expect(headersFor(r, '/x')).toEqual({ 'x-a': 'one, two' });
    expect(headersFor(r, '/y')).toEqual({ 'x-a': 'one' });
  });
});

describe('the deployed _headers file', () => {
  const paths = [
    '/',
    '/index.html',
    '/sw.js',
    '/sw-media.js',
    '/sw-notify.js',
    '/manifest.webmanifest',
    '/workbox-9c191d2f.js',
    '/assets/index-abc123.js',
    '/assets/index-abc123.css',
    '/assets/scenes/lofi-desk/day.1080.mp4',
    '/assets/music/chill/chasing-dreams.mp3',
    '/assets/ambience/wind.mp3',
    '/assets/ui/scene-thumbs/lofi-desk.webp',
    '/icons/icon-192.png',
    '/favicon.svg',
  ];

  it('is within the Pages limits (100 rules, 2000 characters per line)', () => {
    expect(rules.length).toBeLessThanOrEqual(100);
    for (const line of file.split(/\r?\n/)) expect(line.length).toBeLessThanOrEqual(2000);
  });

  it('gives every file the security headers and a CSP that locks everything to the app origin', () => {
    for (const p of paths) {
      const h = headersFor(rules, p);
      expect(h['x-content-type-options'], p).toBe('nosniff');
      expect(h['referrer-policy'], p).toBe('same-origin');
      expect(h['permissions-policy'], p).toContain('camera=()');
      const csp = h['content-security-policy']!;
      expect(csp, p).toContain("default-src 'self'");
      expect(csp, p).toContain("script-src 'self'");
      expect(csp, p).not.toMatch(/script-src[^;]*'unsafe-(inline|eval)'/);
      expect(csp, p).toContain("object-src 'none'");
      expect(csp, p).toContain("frame-ancestors 'none'");
      expect(csp, p).toContain("connect-src 'self'");
      expect(csp, p).not.toMatch(/https?:|\*/); // no other origin, no wildcard
    }
  });

  it('never sets one header from two rules for the same path (Pages would join the values into nonsense)', () => {
    for (const p of paths) {
      const seen = new Map<string, number>();
      for (const rule of rules) {
        if (!matchesPattern(rule.pattern, p)) continue;
        for (const [name] of rule.headers)
          seen.set(name.toLowerCase(), (seen.get(name.toLowerCase()) ?? 0) + 1);
      }
      for (const [name, n] of seen) expect(n, `${name} on ${p}`).toBe(1);
    }
  });

  it('re-checks the app shell on every visit and lets the media be cached for a week', () => {
    for (const p of ['/', '/index.html', '/sw.js', '/sw-media.js', '/sw-notify.js', '/manifest.webmanifest'])
      expect(headersFor(rules, p)['cache-control'], p).toBe('no-cache');
    for (const p of [
      '/assets/scenes/lofi-desk/day.1080.mp4',
      '/assets/music/chill/chasing-dreams.mp3',
      '/assets/ambience/wind.mp3',
    ])
      expect(headersFor(rules, p)['cache-control'], p).toBe('public, max-age=604800');
    // the hashed scripts and styles keep the Pages default (revalidated, and the service worker precaches them anyway)
    expect(headersFor(rules, '/assets/index-abc123.js')['cache-control']).toBeUndefined();
  });
});
