import { describe, expect, it } from 'vitest';
import { clamp01, hslToRgb, perceptualLuminance, rgbToHsl } from './color';

describe('color utilities', () => {
  it('clamp01 clamps out-of-range values and handles NaN safely', () => {
    expect(clamp01(-0.5)).toBe(0);
    expect(clamp01(0)).toBe(0);
    expect(clamp01(0.42)).toBe(0.42);
    expect(clamp01(1)).toBe(1);
    expect(clamp01(2.5)).toBe(1);
    expect(clamp01(Number.NaN)).toBe(0);
    expect(clamp01(Number.NEGATIVE_INFINITY)).toBe(0);
    expect(clamp01(Number.POSITIVE_INFINITY)).toBe(1);
  });

  it('computes Rec. 709 perceptual luminance accurately', () => {
    expect(perceptualLuminance(0, 0, 0)).toBe(0);
    expect(perceptualLuminance(255, 255, 255)).toBeCloseTo(1, 6);
    expect(perceptualLuminance(255, 0, 0)).toBeCloseTo(0.2126, 4);
    expect(perceptualLuminance(0, 255, 0)).toBeCloseTo(0.7152, 4);
    expect(perceptualLuminance(0, 0, 255)).toBeCloseTo(0.0722, 4);
  });

  it('handles achromatic and boundary cases in rgbToHsl/hslToRgb without NaN', () => {
    const cases: readonly [number, number, number][] = [
      [0, 0, 0], // l = 0, s = 0
      [255, 255, 255], // l = 1, s = 0
      [128, 128, 128], // s = 0
      [1, 1, 1],
      [254, 254, 254],
    ];

    for (const [r, g, b] of cases) {
      const [h, s, l] = rgbToHsl(r, g, b);
      expect(Number.isNaN(h)).toBe(false);
      expect(Number.isNaN(s)).toBe(false);
      expect(Number.isNaN(l)).toBe(false);
      expect(h).toBe(0);
      expect(s).toBe(0);

      const [ro, go, bo] = hslToRgb(h, s, l);
      expect(ro).toBe(r);
      expect(go).toBe(g);
      expect(bo).toBe(b);
    }

    // Out-of-bounds and cyclic HSL inputs
    expect(hslToRgb(1.0, 1.0, 0.5)).toEqual([255, 0, 0]);
    expect(hslToRgb(-1 / 3, 1.0, 0.5)).toEqual([0, 0, 255]);
    expect(hslToRgb(Number.NaN, 0, 0.5)).toEqual([128, 128, 128]);
  });

  it('converts primary and secondary colors with exact hues', () => {
    expect(rgbToHsl(255, 0, 0)).toEqual([0, 1, 0.5]);
    const [hg, sg, lg] = rgbToHsl(0, 255, 0);
    expect(hg).toBeCloseTo(1 / 3, 6);
    expect(sg).toBeCloseTo(1, 6);
    expect(lg).toBeCloseTo(0.5, 6);

    const [hb, sb, lb] = rgbToHsl(0, 0, 255);
    expect(hb).toBeCloseTo(2 / 3, 6);
    expect(sb).toBeCloseTo(1, 6);
    expect(lb).toBeCloseTo(0.5, 6);
  });

  it('round-trips RGB -> HSL -> RGB within 1 bit across a 3D color grid', () => {
    const steps = [0, 32, 64, 128, 192, 224, 255];
    for (const r of steps) {
      for (const g of steps) {
        for (const b of steps) {
          const [h, s, l] = rgbToHsl(r, g, b);
          const [ro, go, bo] = hslToRgb(h, s, l);
          expect(Math.abs(ro - r)).toBeLessThanOrEqual(1);
          expect(Math.abs(go - g)).toBeLessThanOrEqual(1);
          expect(Math.abs(bo - b)).toBeLessThanOrEqual(1);
        }
      }
    }
  });
});
