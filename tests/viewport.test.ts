import { describe, expect, it } from 'vitest';
import { classify } from '../src/lib/layout/viewport.svelte';

describe('classify: bố cục theo kích thước thật của khung nhìn', () => {
  it('S24 Ultra dọc và ngang = phone', () => {
    expect(classify(412, 891)).toMatchObject({
      layout: 'phone',
      orientation: 'portrait',
      panelMode: 'sheet',
    });
    expect(classify(891, 412)).toMatchObject({
      layout: 'phone',
      orientation: 'landscape',
      panelMode: 'floating',
    });
  });
  it('MatePad 11.5 (tỉ lệ 3:2) = tablet, ngang dùng panel nổi, dọc dùng bottom sheet', () => {
    const land = classify(1100, 733);
    const port = classify(733, 1100);
    expect(land).toMatchObject({ layout: 'tablet', orientation: 'landscape', panelMode: 'floating' });
    expect(port).toMatchObject({ layout: 'tablet', orientation: 'portrait', panelMode: 'sheet' });
    expect(land.aspect).toBeCloseTo(1.5, 2);
    expect(port.aspect).toBeCloseTo(1.5, 2);
  });
  it('máy tính ≥ 1200 px = desktop; cửa sổ hẹp hơn rơi về tablet', () => {
    expect(classify(1440, 900).layout).toBe('desktop');
    expect(classify(1199, 800).layout).toBe('tablet');
  });
});
