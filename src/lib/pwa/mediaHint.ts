import { MEDIA_PLAYING_MESSAGE } from '$core/offlinePlan';

/**
 * Tells the service worker that a media file has started playing, so it may now copy that file into the media cache
 * (public/sw-media.js). Never throws; files imported on the device (`blob:`) are not the worker's business.
 */
export function notifyMediaPlaying(url: string): void {
  try {
    if (!url || url.startsWith('blob:')) return;
    navigator.serviceWorker?.controller?.postMessage({ type: MEDIA_PLAYING_MESSAGE, url });
  } catch {
    // no service worker (dev server, blocked): nothing to tell
  }
}
