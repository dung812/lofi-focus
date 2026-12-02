import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MEDIA_CACHE } from '../../src/core/offlinePlan';

describe('media cache name', () => {
  const sw = readFileSync(new URL('../../public/sw-media.js', import.meta.url), 'utf8');

  it('the service worker stores media in the cache the offline pack reads and clears', () => {
    expect(sw).toContain(`const MEDIA_CACHE = '${MEDIA_CACHE}';`);
  });

  it('older media caches are deleted when the worker activates (files replaced under the same URL)', () => {
    expect(MEDIA_CACHE).toMatch(/^lofi-media-v\d+$/);
    expect(sw).toMatch(/addEventListener\('activate'/);
    expect(sw).toContain("n.startsWith('lofi-media-') && n !== MEDIA_CACHE");
  });
});
