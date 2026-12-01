/**
 * The veil between two scene variants. Day, rain, night look very different (a bright sky against a grey one), and a plain
 * crossfade between them shows a muddy double exposure. So the change happens in three steps: a veil tinted like the incoming
 * picture (its sky colour at the top, its ground colour at the bottom) rises over the outgoing video, the videos crossfade
 * under it, and the veil clears over the new one. Like weather coming in rather than a cut.
 *
 * Pure: the caller reads the pixels (a tiny copy of each poster) and turns the result into CSS. Only opacity is animated.
 */

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

/** Colour of the top third (sky) and of the bottom third (ground) of a picture. */
export interface Tone {
  top: Rgb;
  bottom: Rgb;
}

/** Relative brightness of a colour, 0 (black) to 1 (white). */
export const luma = (c: Rgb): number => (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255;

/**
 * Average colour of the top and bottom thirds of an RGBA image `width` x `height` (e.g. `getImageData` of a poster drawn
 * 16 x 9). Null when the image is empty.
 */
export function toneOf(rgba: ArrayLike<number>, width: number, height: number): Tone | null {
  if (width < 1 || height < 1 || rgba.length < width * height * 4) return null;
  const band = (from: number, to: number): Rgb => {
    let r = 0;
    let g = 0;
    let b = 0;
    let n = 0;
    for (let y = from; y < to; y++)
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        r += rgba[i]!;
        g += rgba[i + 1]!;
        b += rgba[i + 2]!;
        n++;
      }
    return { r: Math.round(r / n), g: Math.round(g / n), b: Math.round(b / n) };
  };
  const third = Math.max(1, Math.round(height / 3));
  return { top: band(0, third), bottom: band(height - third, height) };
}

/** Below this change of brightness the plain crossfade is smooth enough: no veil. */
export const VEIL_MIN_CHANGE = 0.03;
/** The veil never hides more than this much of the picture. */
export const VEIL_MAX = 0.5;

/**
 * How opaque the veil gets at its peak (0 = no veil), from the larger change of brightness of the two bands. A small change
 * gets a light veil, a bright day turning into a grey rain gets the strongest.
 */
export function veilPeak(from: Tone | null, to: Tone | null): number {
  if (!from || !to) return 0;
  const change = Math.max(
    Math.abs(luma(from.top) - luma(to.top)),
    Math.abs(luma(from.bottom) - luma(to.bottom)),
  );
  if (change < VEIL_MIN_CHANGE) return 0;
  return Math.min(VEIL_MAX, 0.18 + change * 2.2);
}

/** `"r g b"` for `rgb(var(--x) / a)` in CSS. */
export const cssRgb = (c: Rgb): string => `${c.r} ${c.g} ${c.b}`;
