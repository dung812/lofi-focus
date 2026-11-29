/** Lock-screen / media-key / headset controls via the Media Session API. Every call is a no-op when unsupported. */

export interface MediaHandlers {
  play(): void;
  pause(): void;
  previous(): void;
  next(): void;
}

export interface MediaInfo {
  title: string;
  artist: string;
  playing: boolean;
}

const supported = () => typeof navigator !== 'undefined' && 'mediaSession' in navigator;

const ARTWORK = [
  { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
  { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
];

export function bindMediaSession(h: MediaHandlers): void {
  if (!supported()) return;
  const set = (action: MediaSessionAction, fn: () => void) => {
    try {
      navigator.mediaSession.setActionHandler(action, fn);
    } catch {
      /* this browser does not support the action */
    }
  };
  set('play', h.play);
  set('pause', h.pause);
  set('previoustrack', h.previous);
  set('nexttrack', h.next);
}

export function updateMediaSession(info: MediaInfo): void {
  if (!supported()) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: info.title,
      artist: info.artist,
      artwork: ARTWORK,
    });
    navigator.mediaSession.playbackState = info.playing ? 'playing' : 'paused';
  } catch {
    /* ignore */
  }
}
