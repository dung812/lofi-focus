import { edgeDirection } from '$core/boardLogic';
import { insertIndexAt } from '$core/taskOrder';

/**
 * Drag and drop for the task board, on Pointer Events (no library).
 *
 * Markup contract:
 *  - a draggable card has `data-drag-id="<task id>"`; controls inside it that must not start a drag carry `data-nodrag`;
 *    with `data-handle-only` on the card, only an element with `data-drag-handle` starts a drag (list rows);
 *  - a drop target (board column, list section) has `data-drop-zone="<key>"`; the cards of the zone are inside it;
 *  - the vertical scroller of a zone has `data-scroll-y` (or is the zone), the board's horizontal scroller `data-scroll-x`.
 *
 * Mouse: the drag starts after the pointer moved a few pixels. Touch / pen: press and hold (HOLD_MS) without moving, the
 * card lifts (short vibration), then drag; moving before that is a normal scroll. Holding and letting go without moving
 * calls `onHold` (the "Move to" menu). Escape cancels. The lifted card is a clone moved with `transform` only; the
 * insertion point is a thin line. Near an edge the list / board scrolls by itself.
 */
export interface DndOptions {
  onDrop: (id: string, zone: string, beforeId: string | null, fromZone: string) => void;
  onHold?: (id: string) => void;
  /** may a card from zone `from` be dropped in zone `to` (default: yes) */
  accepts?: (from: string, to: string) => boolean;
}

export const HOLD_MS = 350;
const MOUSE_SLOP = 6;
const TOUCH_SLOP = 10;
const EDGE = 56;
const SPEED = 16;

interface Pending {
  id: string;
  card: HTMLElement;
  from: string;
  x0: number;
  y0: number;
  touch: boolean;
}

export class Dnd {
  /** the card being dragged */
  dragId = $state<string | null>(null);
  /** zone under the pointer, null when it would not be accepted */
  zone = $state<string | null>(null);
  /** the last card dropped (for its "landed" animation) */
  dropped = $state<string | null>(null);

  private pending: Pending | null = null;
  private active = false;
  private movedSinceLift = false;
  private holdTimer: ReturnType<typeof setTimeout> | undefined;
  private droppedTimer: ReturnType<typeof setTimeout> | undefined;
  private ghost: HTMLElement | null = null;
  private line: HTMLElement | null = null;
  private dx = 0;
  private dy = 0;
  private px = 0;
  private py = 0;
  private beforeId: string | null = null;
  private raf = 0;
  private root: HTMLElement | null = null;

  constructor(private opts: DndOptions) {}

  /** Wires the root element; returns the cleanup. */
  attach(root: HTMLElement): () => void {
    this.root = root;
    const down = (e: PointerEvent) => this.down(e);
    // once a card is lifted, a touch must not scroll the page: only a non-passive touchmove can stop that
    const touchmove = (e: TouchEvent) => {
      if (this.active && e.cancelable) e.preventDefault();
    };
    const menu = (e: Event) => {
      if ((e.target as Element | null)?.closest?.('[data-drag-id]')) e.preventDefault();
    };
    root.addEventListener('pointerdown', down);
    root.addEventListener('touchmove', touchmove, { passive: false });
    root.addEventListener('contextmenu', menu);
    return () => {
      this.cancel();
      root.removeEventListener('pointerdown', down);
      root.removeEventListener('touchmove', touchmove);
      root.removeEventListener('contextmenu', menu);
      this.root = null;
    };
  }

  private down(e: PointerEvent): void {
    if (this.pending || e.button !== 0) return;
    const target = e.target as Element;
    const card = target.closest<HTMLElement>('[data-drag-id]');
    if (!card || !this.root?.contains(card)) return;
    if (target.closest('[data-nodrag]')) return;
    if (card.hasAttribute('data-handle-only') && !target.closest('[data-drag-handle]')) return;
    const zone = card.closest<HTMLElement>('[data-drop-zone]');
    if (!zone) return;
    const touch = e.pointerType !== 'mouse';
    this.pending = {
      id: card.dataset.dragId!,
      card,
      from: zone.dataset.dropZone!,
      x0: e.clientX,
      y0: e.clientY,
      touch,
    };
    this.px = e.clientX;
    this.py = e.clientY;
    if (touch) this.holdTimer = setTimeout(() => this.lift(), HOLD_MS);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onCancel);
    window.addEventListener('keydown', this.onKey, true);
  }

  private onMove = (e: PointerEvent) => {
    const p = this.pending;
    if (!p) return;
    this.px = e.clientX;
    this.py = e.clientY;
    const dist = Math.hypot(e.clientX - p.x0, e.clientY - p.y0);
    if (!this.active) {
      if (p.touch) {
        if (dist > TOUCH_SLOP) this.cancel(); // a scroll, not a drag
      } else if (dist > MOUSE_SLOP) {
        this.lift();
      }
      return;
    }
    if (dist > TOUCH_SLOP) this.movedSinceLift = true;
    this.place();
    this.hitTest();
  };

  private onUp = () => {
    const p = this.pending;
    if (!p) return;
    if (this.active) {
      if (p.touch && !this.movedSinceLift) {
        const id = p.id;
        this.cancel();
        this.swallowClick();
        this.opts.onHold?.(id);
        return;
      }
      const { id, from } = p;
      const zone = this.zone;
      const before = this.beforeId;
      this.cancel();
      this.swallowClick();
      if (zone) {
        this.opts.onDrop(id, zone, before, from);
        this.dropped = id;
        clearTimeout(this.droppedTimer);
        this.droppedTimer = setTimeout(() => (this.dropped = null), 500);
      }
      return;
    }
    this.cancel();
  };

  private onCancel = () => this.cancel();

  private onKey = (e: KeyboardEvent) => {
    if (this.active && e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.cancel();
    }
  };

  /** The card lifts: clone it under the pointer, dim the original (via `dragId`). */
  private lift(): void {
    const p = this.pending;
    if (!p || this.active || !this.root) return;
    clearTimeout(this.holdTimer);
    this.active = true;
    this.movedSinceLift = false;
    const r = p.card.getBoundingClientRect();
    this.dx = p.x0 - r.left;
    this.dy = p.y0 - r.top;
    const g = p.card.cloneNode(true) as HTMLElement;
    g.removeAttribute('data-drag-id');
    g.setAttribute('aria-hidden', 'true');
    g.classList.add('dnd-ghost');
    // inline, so the card's own (scoped) styles cannot override the floating position
    Object.assign(g.style, {
      position: 'fixed',
      left: '0',
      top: '0',
      margin: '0',
      width: `${r.width}px`,
      height: `${r.height}px`,
      zIndex: 'var(--z-drag)',
      pointerEvents: 'none',
      transition: 'none',
      animation: 'none',
    });
    document.body.appendChild(g);
    this.ghost = g;
    const line = document.createElement('div');
    line.className = 'dnd-line';
    Object.assign(line.style, {
      position: 'fixed',
      left: '0',
      top: '0',
      zIndex: 'var(--z-drag)',
      opacity: '0',
    });
    document.body.appendChild(line);
    this.line = line;
    this.root.dataset.dragging = 'true';
    this.dragId = p.id;
    if (p.touch) navigator.vibrate?.(12);
    this.place();
    this.hitTest();
    this.raf = requestAnimationFrame(this.tick);
  }

  private place(): void {
    if (this.ghost)
      this.ghost.style.transform = `translate3d(${this.px - this.dx}px, ${this.py - this.dy}px, 0) rotate(-2deg) scale(1.04)`;
  }

  private hitTest(): void {
    const root = this.root;
    const p = this.pending;
    if (!root || !p) return;
    const zones = [...root.querySelectorAll<HTMLElement>('[data-drop-zone]')];
    let hit: HTMLElement | null = null;
    for (const z of zones) {
      const r = z.getBoundingClientRect();
      if (this.px >= r.left && this.px <= r.right && this.py >= r.top && this.py <= r.bottom) {
        hit = z;
        break;
      }
    }
    if (!hit) {
      // between two list sections: keep the nearest zone in the same column of the screen
      let best = Infinity;
      for (const z of zones) {
        const r = z.getBoundingClientRect();
        if (this.px < r.left || this.px > r.right) continue;
        const d = this.py < r.top ? r.top - this.py : this.py - r.bottom;
        if (d < best && d < EDGE * 2) {
          best = d;
          hit = z;
        }
      }
    }
    const key = hit?.dataset.dropZone ?? null;
    if (!hit || !key || (this.opts.accepts && !this.opts.accepts(p.from, key))) {
      this.zone = null;
      this.beforeId = null;
      if (this.line) this.line.style.opacity = '0';
      return;
    }
    this.zone = key;
    const cards = [...hit.querySelectorAll<HTMLElement>('[data-drag-id]')].filter(
      (c) => c.dataset.dragId !== p.id,
    );
    const rects = cards.map((c) => c.getBoundingClientRect());
    const i = insertIndexAt(
      rects.map((r) => r.top + r.height / 2),
      this.py,
    );
    this.beforeId = cards[i]?.dataset.dragId ?? null;
    const zr = hit.getBoundingClientRect();
    const y =
      rects.length === 0
        ? zr.top + 12
        : i < rects.length
          ? rects[i]!.top - 4
          : rects[rects.length - 1]!.bottom + 4;
    const left = rects[0]?.left ?? zr.left + 8;
    const width = rects[0]?.width ?? zr.width - 16;
    if (this.line) {
      this.line.style.opacity = '1';
      this.line.style.width = `${width}px`;
      this.line.style.transform = `translate3d(${left}px, ${y - 1.5}px, 0)`;
    }
  }

  /** Scrolls near the edges while dragging, then looks again at what is under the pointer. */
  private tick = () => {
    if (!this.active || !this.root) return;
    let moved = false;
    const xs = this.root.querySelector<HTMLElement>('[data-scroll-x]');
    if (xs && xs.scrollWidth > xs.clientWidth) {
      const r = xs.getBoundingClientRect();
      const dir = edgeDirection(this.px - r.left, r.width, EDGE);
      if (dir !== 0) {
        xs.scrollLeft += dir * SPEED;
        moved = true;
      }
    }
    const zone = this.zone
      ? this.root.querySelector<HTMLElement>(`[data-drop-zone="${CSS.escape(this.zone)}"]`)
      : null;
    const ys = zone?.closest<HTMLElement>('[data-scroll-y]') ?? zone;
    if (ys && ys.scrollHeight > ys.clientHeight) {
      const r = ys.getBoundingClientRect();
      if (this.py < r.top + EDGE) {
        ys.scrollTop -= SPEED;
        moved = true;
      } else if (this.py > r.bottom - EDGE) {
        ys.scrollTop += SPEED;
        moved = true;
      }
    }
    if (moved) this.hitTest();
    this.raf = requestAnimationFrame(this.tick);
  };

  /** After a drag, the browser may still send a click to the card: drop it. */
  private swallowClick(): void {
    const stop = (e: Event) => {
      e.stopPropagation();
      e.preventDefault();
    };
    window.addEventListener('click', stop, true);
    setTimeout(() => window.removeEventListener('click', stop, true), 400);
  }

  cancel(): void {
    clearTimeout(this.holdTimer);
    cancelAnimationFrame(this.raf);
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onCancel);
    window.removeEventListener('keydown', this.onKey, true);
    this.ghost?.remove();
    this.line?.remove();
    this.ghost = null;
    this.line = null;
    if (this.root) delete this.root.dataset.dragging;
    this.pending = null;
    this.active = false;
    this.dragId = null;
    this.zone = null;
    this.beforeId = null;
  }
}
