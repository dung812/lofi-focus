/**
 * The task board (Bảng việc): layout mode and keyboard shortcuts. Pure, so both are unit-tested.
 */

/** Views of the task board, in rail / shortcut order (1 … 6). */
export type WsView = 'today' | 'daily' | 'seasonal' | 'backlog' | 'board' | 'archive';
export const WS_VIEWS: WsView[] = ['today', 'daily', 'seasonal', 'backlog', 'board', 'archive'];

/** Pages of the board that are not task views. */
export type WsPage = WsView | 'tags' | 'guide';

/**
 *  - wide:   three columns (views + tags | list or board | details), desktop.
 *  - medium: icon rail | list or board; details slide over the right side. Tablet and phone held sideways.
 *  - narrow: full screen, views as tabs on top, details open as a page of their own. Phone, tablet upright.
 */
export type WsMode = 'wide' | 'medium' | 'narrow';

export const WS_WIDE_MIN = 1200;
export const WS_MEDIUM_MIN = 800;

export function workspaceMode(width: number, height: number): WsMode {
  if (width >= WS_WIDE_MIN) return 'wide';
  if (width >= WS_MEDIUM_MIN && width > height) return 'medium';
  return 'narrow';
}

export type WsAction =
  | { type: 'new' }
  | { type: 'search' }
  | { type: 'view'; view: WsView }
  | { type: 'move'; delta: 1 | -1 }
  | { type: 'toggleDone' }
  | { type: 'focus' }
  | { type: 'open' }
  | { type: 'select' }
  | { type: 'delete' }
  | { type: 'help' }
  | { type: 'escape' };

export interface KeyInput {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  /** the key went to a text field */
  typing: boolean;
  /** the key went to a button / link / checkbox, which handles Enter and Space itself */
  onControl: boolean;
}

/**
 * The shortcut a key press triggers, or null. Shortcuts never fire while typing (except Escape) or with
 * Ctrl / Cmd / Alt (browser shortcuts stay untouched).
 */
export function shortcutAction(e: KeyInput): WsAction | null {
  if (e.key === 'Escape') return { type: 'escape' };
  if (e.typing || e.ctrlKey || e.metaKey || e.altKey) return null;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (k >= '1' && k <= '6') return { type: 'view', view: WS_VIEWS[Number(k) - 1]! };
  switch (k) {
    case 'n':
      return { type: 'new' };
    case '/':
      return { type: 'search' };
    case 'j':
    case 'ArrowDown':
      return { type: 'move', delta: 1 };
    case 'k':
    case 'ArrowUp':
      return { type: 'move', delta: -1 };
    case 'f':
      return { type: 'focus' };
    case 'e':
      return { type: 'open' };
    case 'x':
      return { type: 'select' };
    case 'Delete':
      return { type: 'delete' };
    case '?':
      return { type: 'help' };
    case ' ':
      return e.onControl ? null : { type: 'toggleDone' };
    case 'Enter':
      return e.onControl ? null : { type: 'open' };
    default:
      return null;
  }
}

/** The id after / before `current` in `ids` (wraps at neither end); the first one when nothing is current. */
export function stepSelection(ids: readonly string[], current: string | null, delta: 1 | -1): string | null {
  if (ids.length === 0) return null;
  const i = current == null ? -1 : ids.indexOf(current);
  if (i < 0) return delta > 0 ? ids[0]! : ids[ids.length - 1]!;
  return ids[Math.min(ids.length - 1, Math.max(0, i + delta))]!;
}
