<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from '../ui/Icon.svelte';
  import IClose from '~icons/lucide/x';
  import { t } from '../i18n/index.svelte';

  /**
   * Bottom sheet 3 mốc: peek (~38%) → half (~62%) → full (~92%) chiều cao khung.
   * Kéo tay cầm để đổi mốc; kéo xuống dưới mốc peek thì đóng. Chỉ animate transform nên luôn 60 fps.
   * Trên tablet dọc (MatePad), sheet rộng tối đa 560 px và canh giữa thay vì kéo hết chiều ngang.
   */
  let {
    title,
    open,
    onclose,
    children,
  }: { title: string; open: boolean; onclose: () => void; children: Snippet } = $props();

  const SNAPS = [0.38, 0.62, 0.92] as const;
  // Opens at the full snap: on a phone the panels are long, so starting at half meant scrolling for most of them.
  // A thin strip of the scene stays visible above it (tap it to close); drag the handle down for half / peek.
  let snap = $state(SNAPS.length - 1);
  let sheetEl: HTMLElement | undefined = $state();
  let dragging = $state(false);
  let dragOffset = $state(0); // px, dương = kéo xuống
  let mounted = $state(false);
  let startY = 0;
  let lastY = 0;
  let lastT = 0;
  let velocity = 0; // px/ms, dương = xuống

  const fullH = () => sheetEl?.offsetHeight ?? 0;
  // Phần sheet được đẩy xuống so với vị trí full
  const restOffset = (i: number) => fullH() * (1 - SNAPS[i]! / SNAPS[SNAPS.length - 1]!);

  $effect(() => {
    // Bật cờ ở frame kế tiếp để chạy animation mở
    const id = requestAnimationFrame(() => (mounted = true));
    return () => cancelAnimationFrame(id);
  });

  function down(e: PointerEvent) {
    dragging = true;
    startY = lastY = e.clientY;
    lastT = e.timeStamp;
    velocity = 0;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent) {
    if (!dragging) return;
    const dt = e.timeStamp - lastT;
    if (dt > 0) velocity = (e.clientY - lastY) / dt;
    lastY = e.clientY;
    lastT = e.timeStamp;
    const base = restOffset(snap);
    const raw = base + (e.clientY - startY);
    // Không cho kéo cao hơn mốc full
    dragOffset = Math.max(0, raw) - base;
  }
  function up() {
    if (!dragging) return;
    dragging = false;
    const pos = restOffset(snap) + dragOffset;
    dragOffset = 0;
    // Quán tính: vuốt nhanh thì nhảy mốc theo hướng vuốt
    const projected = pos + velocity * 180;
    const lowest = restOffset(0);
    if (projected > lowest + fullH() * 0.14) {
      onclose();
      return;
    }
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < SNAPS.length; i++) {
      const d = Math.abs(restOffset(i) - projected);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    snap = best;
  }
  function key(e: KeyboardEvent) {
    if (e.key === 'ArrowUp') snap = Math.min(SNAPS.length - 1, snap + 1);
    else if (e.key === 'ArrowDown') snap = Math.max(0, snap - 1);
    else return;
    e.preventDefault();
  }

  const shown = $derived(mounted && open);
  const offset = $derived(!shown ? fullH() || 9999 : restOffset(snap) + dragOffset);
  // The part of the sheet below the screen edge (at the peek / half snaps). The body leaves that part out of its own
  // box (margin), so its scroll area is exactly what is on screen: the last rows can be scrolled up into view and
  // scrollIntoView / keyboard focus work inside it instead of targeting off-screen content.
  const hiddenPx = $derived(shown ? Math.round(restOffset(snap)) : 0);
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && onclose()} />

<div class="scrim" class:in={shown} role="presentation" onclick={onclose}></div>
<div
  class="sheet"
  class:dragging
  bind:this={sheetEl}
  style:transform="translate3d(0, {offset}px, 0)"
  style:--hidden="{hiddenPx}px"
  role="dialog"
  aria-modal="false"
  aria-label={title}
>
  <div
    class="handle"
    role="slider"
    tabindex="0"
    aria-label={title}
    aria-orientation="vertical"
    aria-valuemin={0}
    aria-valuemax={SNAPS.length - 1}
    aria-valuenow={snap}
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
    onkeydown={key}
  >
    <span class="grip"></span>
  </div>
  <header>
    <h2>{title}</h2>
    <button type="button" class="close" aria-label={t('panel.close')} onclick={onclose}>
      <Icon icon={IClose} size={22} />
    </button>
  </header>
  <div class="body">{@render children()}</div>
</div>

<style>
  .scrim {
    position: absolute;
    inset: 0;
    z-index: calc(var(--z-sheet) - 1);
    background: var(--c-scrim);
    opacity: 0;
    transition: opacity var(--dur-base) var(--ease-out);
  }
  .scrim.in {
    opacity: 1;
  }
  .sheet {
    position: absolute;
    z-index: var(--z-sheet);
    left: 50%;
    bottom: 0;
    width: min(100%, 560px);
    margin-left: calc(min(100%, 560px) / -2);
    height: 92dvh;
    display: flex;
    flex-direction: column;
    background: var(--c-surface-solid);
    border: 1px solid var(--c-border);
    border-bottom: 0;
    border-radius: var(--r-lg) var(--r-lg) 0 0;
    transition: transform var(--dur-slow) var(--ease-out);
    will-change: transform;
    padding-bottom: var(--safe-bottom);
  }
  .sheet.dragging {
    transition: none;
  }
  .handle {
    flex: none;
    display: grid;
    place-items: center;
    height: 28px;
    cursor: grab;
    touch-action: none;
  }
  .grip {
    width: 44px;
    height: 5px;
    border-radius: var(--r-pill);
    background: var(--c-border);
  }
  header {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 var(--s-4) var(--s-2) var(--s-5);
  }
  h2 {
    font-family: var(--font-display);
    font-size: var(--fs-lg);
    font-weight: 600;
  }
  .close {
    display: grid;
    place-items: center;
    width: var(--tap);
    height: var(--tap);
    border-radius: 50%;
    color: var(--c-text-dim);
  }
  .body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    margin-bottom: var(--hidden, 0px);
    padding: var(--s-2) var(--s-5) var(--s-5);
  }
</style>
