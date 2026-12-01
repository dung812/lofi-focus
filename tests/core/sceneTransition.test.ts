import { describe, expect, it } from 'vitest';
import {
  VEIL_MAX,
  cssRgb,
  luma,
  toneOf,
  veilPeak,
  type Rgb,
  type Tone,
} from '../../src/core/sceneTransition';

/** An RGBA image `w` x `h` whose rows are painted by `row(y)`. */
const image = (w: number, h: number, row: (y: number) => Rgb) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = row(y);
      data.set([c.r, c.g, c.b, 255], (y * w + x) * 4);
    }
  return data;
};
const grey = (v: number): Rgb => ({ r: v, g: v, b: v });
const flat = (v: number): Tone => ({ top: grey(v), bottom: grey(v) });

describe('scene transition veil', () => {
  it('reads the sky (top third) and the ground (bottom third) of a picture separately', () => {
    const sky: Rgb = { r: 140, g: 190, b: 230 };
    const ground: Rgb = { r: 60, g: 90, b: 30 };
    const tone = toneOf(
      image(16, 9, (y) => (y < 3 ? sky : y >= 6 ? ground : grey(0))),
      16,
      9,
    );
    expect(tone).toEqual({ top: sky, bottom: ground });
    expect(toneOf(new Uint8ClampedArray(0), 16, 9)).toBeNull();
    expect(toneOf(new Uint8ClampedArray(4), 0, 0)).toBeNull();
  });

  it('brightness runs from 0 (black) to 1 (white), green counting most', () => {
    expect(luma(grey(0))).toBe(0);
    expect(luma(grey(255))).toBeCloseTo(1);
    expect(luma({ r: 0, g: 255, b: 0 })).toBeGreaterThan(luma({ r: 255, g: 0, b: 0 }));
  });

  it('no veil for nearly the same picture or an unreadable poster; a stronger one for a bigger change, never above the cap', () => {
    expect(veilPeak(flat(120), flat(122))).toBe(0);
    expect(veilPeak(null, flat(100))).toBe(0);
    expect(veilPeak(flat(100), null)).toBe(0);
    const small = veilPeak(flat(120), flat(105));
    const big = veilPeak(flat(120), flat(60));
    expect(small).toBeGreaterThan(0);
    expect(big).toBeGreaterThan(small);
    expect(veilPeak(flat(255), flat(0))).toBe(VEIL_MAX);
  });

  it('a bright sky turning grey counts even when the ground hardly changes (the sky is what jumps on rain)', () => {
    const day: Tone = { top: { r: 200, g: 215, b: 225 }, bottom: grey(100) };
    const rain: Tone = { top: { r: 130, g: 140, b: 145 }, bottom: grey(98) };
    expect(veilPeak(day, rain)).toBeGreaterThan(0.3);
    expect(veilPeak(rain, day)).toBe(veilPeak(day, rain)); // the same both ways
  });

  it('writes a colour for rgb(var(--x) / a)', () => {
    expect(cssRgb({ r: 1, g: 22, b: 133 })).toBe('1 22 133');
  });
});
