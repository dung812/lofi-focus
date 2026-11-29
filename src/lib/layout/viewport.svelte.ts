/**
 * Phân loại thiết bị theo kích thước thật của khung nhìn, không đoán theo tên máy.
 *
 *  - phone:   cạnh ngắn < 600 CSS px (S24 Ultra: 412 × 891, kể cả khi xoay ngang)
 *  - tablet:  cạnh ngắn ≥ 600 và chiều rộng < 1200 (HUAWEI MatePad 11.5, màn 2200×1440, tỉ lệ 3:2)
 *  - desktop: chiều rộng ≥ 1200
 *
 * Kết quả được ghi vào <html data-layout data-orient data-panel data-aspect> để CSS dùng trực tiếp.
 */
export type Layout = 'phone' | 'tablet' | 'desktop';
export type Orientation = 'landscape' | 'portrait';
/** 'sheet' = bottom sheet kéo được; 'floating' = panel nổi bên phải. */
export type PanelMode = 'sheet' | 'floating';

export const PHONE_MAX_SHORT_SIDE = 600;
export const DESKTOP_MIN_WIDTH = 1200;

export function classify(
  width: number,
  height: number,
): { layout: Layout; orientation: Orientation; panelMode: PanelMode; aspect: number } {
  const orientation: Orientation = width >= height ? 'landscape' : 'portrait';
  const short = Math.min(width, height);
  const layout: Layout =
    short < PHONE_MAX_SHORT_SIDE ? 'phone' : width >= DESKTOP_MIN_WIDTH ? 'desktop' : 'tablet';
  // Chỉ bottom sheet khi màn dọc (điện thoại, máy tính bảng dọc). Màn ngang luôn đủ chỗ cho panel nổi.
  const panelMode: PanelMode = orientation === 'portrait' ? 'sheet' : 'floating';
  const aspect = Math.max(width, height) / Math.max(1, short);
  return { layout, orientation, panelMode, aspect };
}

class Viewport {
  width = $state(1280);
  height = $state(720);
  dpr = $state(1);
  coarse = $state(false);
  standalone = $state(false);

  info = $derived(classify(this.width, this.height));
  layout = $derived(this.info.layout);
  orientation = $derived(this.info.orientation);
  panelMode = $derived(this.info.panelMode);
  aspect = $derived(this.info.aspect);

  private started = false;

  start(): void {
    if (this.started || typeof window === 'undefined') return;
    this.started = true;
    const read = () => {
      this.width = Math.round(window.visualViewport?.width ?? window.innerWidth);
      this.height = Math.round(window.visualViewport?.height ?? window.innerHeight);
      this.dpr = window.devicePixelRatio || 1;
      this.apply();
    };
    const coarseMq = window.matchMedia('(pointer: coarse)');
    const standaloneMq = window.matchMedia('(display-mode: standalone)');
    const readMq = () => {
      this.coarse = coarseMq.matches;
      this.standalone = standaloneMq.matches;
    };
    readMq();
    read();
    window.addEventListener('resize', read, { passive: true });
    window.addEventListener('orientationchange', read, { passive: true });
    coarseMq.addEventListener('change', readMq);
    standaloneMq.addEventListener('change', readMq);
  }

  private apply(): void {
    const ds = document.documentElement.dataset;
    ds.layout = this.layout;
    ds.orient = this.orientation;
    ds.panel = this.panelMode;
    // Tỉ lệ khung gần 3:2 (1.4–1.6) là máy tính bảng MatePad; video 16:9 cắt ít hơn so với khung 3:2.
    ds.aspect =
      this.aspect < 1.38 ? 'square' : this.aspect < 1.62 ? '3x2' : this.aspect < 1.95 ? '16x9' : 'tall';
  }
}

export const viewport = new Viewport();
