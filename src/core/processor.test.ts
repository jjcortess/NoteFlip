import { describe, expect, it } from 'vitest';
import { rgbToHsl } from './color';
import { processImage } from './processor';
import {
  DEFAULT_PROCESS_OPTIONS,
  PRESET_DEFAULTS,
  type PresetMode,
  type ProcessOptions,
  type TargetTheme,
} from './types';

function circularHueDistance(h1: number, h2: number): number {
  const diff = Math.abs(h1 - h2);
  return Math.min(diff, 1 - diff);
}

function makeSolidImage(
  width: number,
  height: number,
  r: number,
  g: number,
  b: number,
  a = 255,
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = r;
    buf[i + 1] = g;
    buf[i + 2] = b;
    buf[i + 3] = a;
  }
  return buf;
}

describe('processImage (src/core/processor.ts)', () => {
  it('validates dimensions and buffer bounds safely', () => {
    const sample = new Uint8ClampedArray(16);
    expect(processImage(sample, 0, 4)).toEqual(new Uint8ClampedArray(0));
    expect(processImage(sample, 4, -2)).toEqual(new Uint8ClampedArray(0));
    expect(() => processImage(new Uint8ClampedArray(15), 2, 2)).toThrow(RangeError);
  });

  it('never mutates the input src buffer across all presets and themes', () => {
    const src = new Uint8ClampedArray([
      255, 255, 255, 255,
      0, 0, 0, 255,
      210, 30, 40, 255,
      150, 150, 150, 180,
    ]);
    const snapshot = new Uint8ClampedArray(src);
    const presets: readonly PresetMode[] = ['digital', 'photo', 'monochrome'];
    const themes: readonly TargetTheme[] = ['dark', 'light'];

    for (const preset of presets) {
      for (const targetTheme of themes) {
        const options: ProcessOptions = {
          preset,
          targetTheme,
          ...PRESET_DEFAULTS[preset],
        };
        const out = processImage(src, 2, 2, options);
        expect(out).not.toBe(src);
        expect(src).toEqual(snapshot);
      }
    }
  });

  it('converts pure white and near-white background to alpha = 0 while keeping #EAEAEA soft grids by default in digital', () => {
    const white = makeSolidImage(4, 4, 255, 255, 255);
    const nearWhite = makeSolidImage(4, 4, 250, 250, 250);

    for (const preset of ['digital', 'photo', 'monochrome'] as const) {
      const opts: ProcessOptions = {
        preset,
        targetTheme: 'dark',
        ...PRESET_DEFAULTS[preset],
      };
      expect(processImage(white, 4, 4, opts)[3]).toBe(0);
      expect(processImage(nearWhite, 4, 4, opts)[3]).toBe(0);
    }

    // #EAEAEA (234, 234, 234) should remain visible under default digital threshold (0.35 => t0 ≈ 0.056)
    const softGrid = new Uint8ClampedArray([234, 234, 234, 255]);
    const defaultDigitalOut = processImage(softGrid, 1, 1, DEFAULT_PROCESS_OPTIONS);
    expect(defaultDigitalOut[3]).toBeGreaterThan(0);

    // Increasing threshold removes the soft grid
    const aggressiveOut = processImage(softGrid, 1, 1, {
      ...DEFAULT_PROCESS_OPTIONS,
      threshold: 0.75,
    });
    expect(aggressiveOut[3]).toBe(0);
  });

  it('maps black text to opaque white (#FFFFFF) in dark theme and opaque black (#000000) in light theme', () => {
    // 5x5 white image with center black pixel (2,2) so photo/monochrome local background sees paper
    const img = makeSolidImage(5, 5, 255, 255, 255);
    const centerIdx = (2 * 5 + 2) * 4;
    img[centerIdx] = 0;
    img[centerIdx + 1] = 0;
    img[centerIdx + 2] = 0;

    for (const preset of ['digital', 'photo', 'monochrome'] as const) {
      const darkOut = processImage(img, 5, 5, {
        preset,
        targetTheme: 'dark',
        ...PRESET_DEFAULTS[preset],
      });
      expect(Array.from(darkOut.slice(centerIdx, centerIdx + 4))).toEqual([
        255, 255, 255, 255,
      ]);
      expect(darkOut[3]).toBe(0); // corner background is transparent

      const lightOut = processImage(img, 5, 5, {
        preset,
        targetTheme: 'light',
        ...PRESET_DEFAULTS[preset],
      });
      expect(Array.from(lightOut.slice(centerIdx, centerIdx + 4))).toEqual([
        0, 0, 0, 255,
      ]);
      expect(lightOut[3]).toBe(0);
    }
  });

  it('produces a smooth continuous anti-aliasing alpha ramp and decontaminates white halos on edges', () => {
    // Grayscale ramp from white (255) to black (0)
    const levels = [255, 225, 190, 150, 100, 40, 0];
    const ramp = new Uint8ClampedArray(levels.length * 4);
    levels.forEach((v, i) => {
      ramp[i * 4] = v;
      ramp[i * 4 + 1] = v;
      ramp[i * 4 + 2] = v;
      ramp[i * 4 + 3] = 255;
    });

    const out = processImage(ramp, levels.length, 1, DEFAULT_PROCESS_OPTIONS);
    const alphas = levels.map((_, i) => out[i * 4 + 3]);

    expect(alphas[0]).toBe(0);
    expect(alphas[alphas.length - 1]).toBe(255);

    // Monotonically non-decreasing with genuine intermediate semi-transparent steps
    let intermediateCount = 0;
    for (let i = 1; i < alphas.length; i++) {
      expect(alphas[i]).toBeGreaterThanOrEqual(alphas[i - 1]);
      if (alphas[i] > 0 && alphas[i] < 255) {
        intermediateCount++;
      }
    }
    expect(intermediateCount).toBeGreaterThanOrEqual(3);

    // Verify halo decontamination on semi-transparent anti-aliased gray pixel (190, 190, 190):
    // Without unblending, 190/255 (L=0.745) would invert to dark gray ~65/255 in dark mode!
    // With unblending, it recovers near-pure white RGB (>= 240).
    const edgeIdx = 2 * 4; // level 190
    expect(out[edgeIdx + 3]).toBeGreaterThan(0);
    expect(out[edgeIdx + 3]).toBeLessThan(255);
    expect(out[edgeIdx]).toBeGreaterThanOrEqual(240);
    expect(out[edgeIdx + 1]).toBeGreaterThanOrEqual(240);
    expect(out[edgeIdx + 2]).toBeGreaterThanOrEqual(240);

    // Pale pink anti-aliased edge of a red curve on white: (250, 205, 205)
    const pinkEdge = new Uint8ClampedArray([250, 205, 205, 255]);
    const pinkOut = processImage(pinkEdge, 1, 1, DEFAULT_PROCESS_OPTIONS);
    expect(pinkOut[3]).toBeGreaterThan(0);
    expect(pinkOut[3]).toBeLessThan(255);
    const [hPink, sPink, lPink] = rgbToHsl(pinkOut[0], pinkOut[1], pinkOut[2]);
    expect(circularHueDistance(hPink, 0)).toBeLessThan(0.02);
    expect(sPink).toBeGreaterThan(0.7);
    expect(lPink).toBeGreaterThanOrEqual(0.55);
  });

  it('preserves hue H and guarantees dark-sheet readability for red, blue, green and yellow curves', () => {
    const testColors: readonly [number, number, number][] = [
      [210, 25, 25], // Red
      [25, 65, 215], // Blue
      [0, 0, 255], // Pure deep blue (needs lightness floor on #121214)
      [20, 155, 55], // Green
      [235, 185, 0], // Amber / Yellow plot curve
    ];

    for (const [r, g, b] of testColors) {
      const [hIn] = rgbToHsl(r, g, b);
      // Place colored pixel at center of 7x7 white patch so both digital and photo can be verified
      const patch = makeSolidImage(7, 7, 255, 255, 255);
      const center = (3 * 7 + 3) * 4;
      patch[center] = r;
      patch[center + 1] = g;
      patch[center + 2] = b;

      for (const preset of ['digital', 'photo'] as const) {
        const out = processImage(patch, 7, 7, {
          preset,
          targetTheme: 'dark',
          ...PRESET_DEFAULTS[preset],
        });
        const ro = out[center];
        const go = out[center + 1];
        const bo = out[center + 2];
        const ao = out[center + 3];

        expect(ao).toBe(255);
        const [hOut, sOut, lOut] = rgbToHsl(ro, go, bo);
        expect(circularHueDistance(hIn, hOut)).toBeLessThan(0.025);
        expect(sOut).toBeGreaterThan(0.5);
        expect(lOut).toBeGreaterThanOrEqual(0.58);
      }
    }
  });

  it('eliminates warm lighting casts (220, 200, 165) and strong shadow gradients in photo preset while preserving ink', () => {
    const width = 120;
    const height = 80;
    const photo = new Uint8ClampedArray(width * height * 4);

    // Warm paper (220, 200, 165) with horizontal shadow factor from 0.55 (left) to 1.0 (right)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const shade = 0.55 + 0.45 * (x / (width - 1));
        const idx = (y * width + x) * 4;
        photo[idx] = Math.round(220 * shade);
        photo[idx + 1] = Math.round(200 * shade);
        photo[idx + 2] = Math.round(165 * shade);
        photo[idx + 3] = 255;
      }
    }

    // Draw dark ink stroke at x=20 (inside deep warm shadow) and x=95 (inside bright warm light), y=35..45
    for (let y = 35; y <= 45; y++) {
      for (const sx of [20, 95]) {
        const idx = (y * width + sx) * 4;
        photo[idx] = 22;
        photo[idx + 1] = 22;
        photo[idx + 2] = 24;
      }
    }

    const out = processImage(photo, width, height, {
      preset: 'photo',
      targetTheme: 'dark',
      ...PRESET_DEFAULTS.photo,
    });

    // Warm shadowed background (x=5, y=10), mid background (x=60, y=10), and warm bright background (x=115, y=10) => alpha = 0
    for (const bx of [0, 5, 60, 115, 119]) {
      const bgIdx = (10 * width + bx) * 4;
      expect(out[bgIdx + 3]).toBe(0);
    }

    // Both shadowed stroke (x=20, y=40) and bright stroke (x=95, y=40) must remain crisp white & high opacity
    for (const sx of [20, 95]) {
      const strokeIdx = (40 * width + sx) * 4;
      expect(out[strokeIdx + 3]).toBeGreaterThan(220);
      expect(out[strokeIdx]).toBeGreaterThan(230);
      expect(out[strokeIdx + 1]).toBeGreaterThan(230);
      expect(out[strokeIdx + 2]).toBeGreaterThan(230);
    }
  });

  it('outputs pure #FFFFFF or #000000 RGB in monochrome preset across shadowed backgrounds', () => {
    const width = 60;
    const height = 40;
    const img = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const bg = Math.round(120 + 120 * (x / (width - 1)));
        const idx = (y * width + x) * 4;
        img[idx] = bg;
        img[idx + 1] = bg;
        img[idx + 2] = bg;
        img[idx + 3] = 255;
      }
    }
    // Colored pen pixel in shadow at (15, 20)
    const penIdx = (20 * width + 15) * 4;
    img[penIdx] = 20;
    img[penIdx + 1] = 40;
    img[penIdx + 2] = 130;

    const darkMono = processImage(img, width, height, {
      preset: 'monochrome',
      targetTheme: 'dark',
      ...PRESET_DEFAULTS.monochrome,
    });
    expect(darkMono[3]).toBe(0);
    expect(Array.from(darkMono.slice(penIdx, penIdx + 3))).toEqual([255, 255, 255]);
    expect(darkMono[penIdx + 3]).toBeGreaterThan(200);

    const lightMono = processImage(img, width, height, {
      preset: 'monochrome',
      targetTheme: 'light',
      ...PRESET_DEFAULTS.monochrome,
    });
    expect(Array.from(lightMono.slice(penIdx, penIdx + 3))).toEqual([0, 0, 0]);
    expect(lightMono[penIdx + 3]).toBeGreaterThan(200);
  });

  it('handles 1x1 edge cases and preserves already-transparent pixels without turning [0,0,0,0] into ink', () => {
    // 1x1 white, 1x1 black, and 1x1 warm paper in photo
    expect(
      Array.from(
        processImage(new Uint8ClampedArray([255, 255, 255, 255]), 1, 1, DEFAULT_PROCESS_OPTIONS),
      ),
    ).toEqual([0, 0, 0, 0]);

    expect(
      Array.from(
        processImage(new Uint8ClampedArray([0, 0, 0, 255]), 1, 1, DEFAULT_PROCESS_OPTIONS),
      ),
    ).toEqual([255, 255, 255, 255]);

    expect(
      processImage(new Uint8ClampedArray([220, 200, 165, 255]), 1, 1, {
        preset: 'photo',
        targetTheme: 'dark',
        ...PRESET_DEFAULTS.photo,
      })[3],
    ).toBe(0);

    // Already-transparent pixels [0,0,0,0] and [200,10,10,0] + semi-transparent black [0,0,0,128]
    const mixedAlpha = new Uint8ClampedArray([
      0, 0, 0, 0,
      200, 10, 10, 0,
      0, 0, 0, 128,
      0, 0, 0, 255,
    ]);

    for (const preset of ['digital', 'photo', 'monochrome'] as const) {
      const out = processImage(mixedAlpha, 4, 1, {
        preset,
        targetTheme: 'dark',
        ...PRESET_DEFAULTS[preset],
      });
      // First two pixels had alpha=0 => must remain completely transparent [0,0,0,0]
      expect(Array.from(out.slice(0, 4))).toEqual([0, 0, 0, 0]);
      expect(Array.from(out.slice(4, 8))).toEqual([0, 0, 0, 0]);

      // Semi-transparent black pixel => semi-transparent white
      expect(out[8]).toBe(255);
      expect(out[9]).toBe(255);
      expect(out[10]).toBe(255);
      expect(out[11]).toBeGreaterThan(0);
      expect(out[11]).toBeLessThan(255);

      // Opaque black pixel => opaque white
      expect(Array.from(out.slice(12, 16))).toEqual([255, 255, 255, 255]);
    }
  });
});
