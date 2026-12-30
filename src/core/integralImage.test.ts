import { describe, expect, it } from 'vitest';
import {
  buildChannelIntegralImageFromRgba,
  buildIntegralImage,
  buildLuminanceIntegralImageFromRgba,
  getLocalMean,
} from './integralImage';

function bruteForceMean(
  values: ArrayLike<number>,
  width: number,
  height: number,
  x: number,
  y: number,
  radius: number,
): number {
  const r = Math.max(0, Math.floor(radius));
  const x0 = Math.max(0, x - r);
  const x1 = Math.min(width - 1, x + r);
  const y0 = Math.max(0, y - r);
  const y1 = Math.min(height - 1, y + r);

  let sum = 0;
  let count = 0;
  for (let py = y0; py <= y1; py++) {
    for (let px = x0; px <= x1; px++) {
      sum += values[py * width + px];
      count++;
    }
  }
  return sum / count;
}

describe('integralImage (Summed-Area Table)', () => {
  it('matches brute-force local mean across interior, edges and corners for multiple radii', () => {
    const width = 19;
    const height = 13;
    const values = new Float64Array(width * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        values[y * width + x] = Math.sin(x * 0.7) * 0.4 + Math.cos(y * 1.1) * 0.3 + 0.5;
      }
    }

    const sat = buildIntegralImage(values, width, height);
    expect(sat.data).toBeInstanceOf(Float64Array);
    expect(sat.data.length).toBe((width + 1) * (height + 1));

    for (const radius of [0, 1, 3, 8, 40]) {
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const actual = getLocalMean(sat, x, y, radius);
          const expected = bruteForceMean(values, width, height, x, y, radius);
          expect(actual).toBeCloseTo(expected, 10);
        }
      }
    }
  });

  it('reuses a shared Float64Array cleanly without stale data leakage', () => {
    const width = 8;
    const height = 6;
    const shared = new Float64Array((width + 1) * (height + 1));
    shared.fill(99999);

    const values = new Float64Array(width * height).fill(0.75);
    const sat = buildIntegralImage(values, width, height, shared);

    expect(sat.data).toBe(shared);
    expect(getLocalMean(sat, 0, 0, 2)).toBeCloseTo(0.75, 12);
    expect(getLocalMean(sat, width - 1, height - 1, 3)).toBeCloseTo(0.75, 12);
  });

  it('maintains Float64 precision without 32-bit overflow on large magnitude sums', () => {
    // 200 x 200 = 40,000 cells each holding 100,000 => total sum 4e9 (> 2^32 uint32 & > 2^24 float32 mantissa)
    const width = 200;
    const height = 200;
    const cellValue = 100_000.25;
    const values = new Float64Array(width * height).fill(cellValue);
    const sat = buildIntegralImage(values, width, height);

    expect(getLocalMean(sat, 100, 100, 500)).toBeCloseTo(cellValue, 8);
    expect(getLocalMean(sat, 199, 199, 0)).toBeCloseTo(cellValue, 8);
  });

  it('builds RGBA channel and luminance SATs treating transparent pixels as white (1.0)', () => {
    // 2x1 image: pixel 0 is transparent black [0,0,0,0], pixel 1 is opaque black [0,0,0,255]
    const rgba = new Uint8ClampedArray([0, 0, 0, 0, 0, 0, 0, 255]);
    const rSat = buildChannelIntegralImageFromRgba(rgba, 2, 1, 0);
    const ySat = buildLuminanceIntegralImageFromRgba(rgba, 2, 1);

    expect(getLocalMean(rSat, 0, 0, 0)).toBeCloseTo(1, 8);
    expect(getLocalMean(rSat, 1, 0, 0)).toBeCloseTo(0, 8);
    expect(getLocalMean(ySat, 0, 0, 1)).toBeCloseTo(0.5, 8);
  });

  it('handles zero dimensions and throws RangeError on undersized input buffers', () => {
    const empty = buildIntegralImage([], 0, 10);
    expect(empty.data.length).toBe(0);
    expect(getLocalMean(empty, 0, 0, 5)).toBe(0);

    expect(() => buildIntegralImage([1, 2, 3], 2, 2)).toThrow(RangeError);
    expect(() =>
      buildChannelIntegralImageFromRgba(new Uint8ClampedArray(4), 2, 1, 0),
    ).toThrow(RangeError);
  });
});
