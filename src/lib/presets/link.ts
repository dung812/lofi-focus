/**
 * True when the page was opened from a mix share link (`#mix=…`). Evaluated once, at load, before anything removes the
 * hash; it lets the app load the preset code only when a link actually arrived.
 */
export const sharedLinkPresent: boolean =
  typeof location !== 'undefined' && /(?:^#|&)mix=/.test(location.hash);
