import { clamp01, hslToRgb, perceptualLuminance01, rgbToHsl } from './color';
import {
  buildChannelIntegralImageFromRgba,
  buildLuminanceIntegralImageFromRgba,
  getLocalMean,
} from './integralImage';
import { DEFAULT_PROCESS_OPTIONS, type ProcessOptions, type TargetTheme } from './types';

const INV_255 = 1 / 255;
/** Suelo mínimo de iluminación local para evitar división por 0 y vaciado de bloques oscuros sólidos. */
const MIN_LOCAL_BG = 0.2;
/** Suelo de luminosidad HSL cromática para garantizar legibilidad sobre papel oscuro (#121214). */
const DARK_THEME_CHROMA_LIGHTNESS_FLOOR = 0.6;
/** Umbral debajo del cual un píxel casi neutro se trata como acromático para no teñir ruido de escaneo. */
const ACHROMATIC_SATURATION_CUTOFF = 0.04;

function smoothstep01(t: number): number {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

function computeWindowRadius(width: number, height: number): number {
  return Math.max(3, Math.round(Math.max(width, height) * 0.06));
}

function adaptForegroundColor(
  rf: number,
  gf: number,
  bf: number,
  targetTheme: TargetTheme,
  contrast: number,
): [number, number, number] {
  const chroma = Math.max(rf, gf, bf) - Math.min(rf, gf, bf);
  // Amortigua la singularidad de saturación HSL cerca de L=0 ante leve ruido cromático en tinta negra
  const chromaWeight = smoothstep01((chroma - 0.04) / 0.1);

  if (targetTheme === 'dark') {
    const [hue, rawSat, light] = rgbToHsl(rf * 255, gf * 255, bf * 255);
    const sat = rawSat * chromaWeight;

    if (sat < ACHROMATIC_SATURATION_CUTOFF) {
      const lInv = clamp01(1 - light + (contrast - 0.5) * 0.12 * light);
      const v = Math.round(lInv * 255);
      return [v, v, v];
    }

    const sAdj = clamp01(sat * (1.05 + 0.15 * contrast));
    const lBase = 1 - light;
    const lChroma =
      lBase * (1 - sAdj) + Math.max(lBase, DARK_THEME_CHROMA_LIGHTNESS_FLOOR) * sAdj;
    const lFinal = clamp01(lChroma + (contrast - 0.5) * 0.1 * (1 - lChroma));

    return hslToRgb(hue, sAdj, lFinal);
  }

  // targetTheme === 'light'
  if (Math.abs(contrast - 0.5) <= 1e-6) {
    return [Math.round(rf * 255), Math.round(gf * 255), Math.round(bf * 255)];
  }

  const [hue, rawSat, light] = rgbToHsl(rf * 255, gf * 255, bf * 255);
  const sat = rawSat * chromaWeight;
  const lFinal = clamp01(light * (1 - 0.15 * (contrast - 0.5)));
  const sFinal =
    sat < ACHROMATIC_SATURATION_CUTOFF
      ? sat
      : clamp01(sat * (1 + 0.1 * (contrast - 0.5)));

  return hslToRgb(hue, sFinal, lFinal);
}

/**
 * Procesa una imagen RGBA cruda sin mutar jamás `src`, devolviendo un nuevo `Uint8ClampedArray`.
 * 100 % libre de dependencias del DOM / Canvas / Window.
 */
export function processImage(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  options: ProcessOptions = DEFAULT_PROCESS_OPTIONS,
): Uint8ClampedArray {
  if (width <= 0 || height <= 0 || !Number.isFinite(width) || !Number.isFinite(height)) {
    return new Uint8ClampedArray(0);
  }

  const w = Math.floor(width);
  const h = Math.floor(height);
  if (w <= 0 || h <= 0) {
    return new Uint8ClampedArray(0);
  }

  const pixelCount = w * h;
  const byteLength = pixelCount * 4;
  if (src.length < byteLength) {
    throw new RangeError(
      `Invalid input buffer length: expected at least ${byteLength} bytes for ${w}x${h}, got ${src.length}.`,
    );
  }

  const { preset, targetTheme } = options;
  const th = clamp01(options.threshold);
  const ct = clamp01(options.contrast);

  const t0 = preset === 'digital' ? 0.015 + 0.335 * th * th : 0.04 + 0.4 * th * th;
  const deltaT = Math.max(0.15, 0.75 - 0.58 * ct);
  const t1 = Math.max(t0 + 0.15, Math.min(0.98, t0 + deltaT));
  const invSpan = 1 / (t1 - t0);
  const gammaAlpha = 1.15 - 0.5 * ct;

  const out = new Uint8ClampedArray(byteLength);

  if (preset === 'monochrome') {
    const windowRadius = computeWindowRadius(w, h);
    const sat = buildLuminanceIntegralImageFromRgba(src, w, h);
    const fgByte = targetTheme === 'dark' ? 255 : 0;
    const blackFloor = 0.08 + 0.14 * ct;
    const invBlackSpan = 1 / (1 - blackFloor);

    for (let y = 0; y < h; y++) {
      const rowPixelStart = y * w * 4;
      for (let x = 0; x < w; x++) {
        const idx = rowPixelStart + x * 4;
        const srcA = src[idx + 3];
        if (srcA === 0) {
          continue;
        }

        const yRawPixel = perceptualLuminance01(
          src[idx] * INV_255,
          src[idx + 1] * INV_255,
          src[idx + 2] * INV_255,
        );
        const localBg = Math.max(getLocalMean(sat, x, y, windowRadius), MIN_LOCAL_BG);
        const yNorm = clamp01((yRawPixel / localBg - blackFloor) * invBlackSpan);
        const d = 1 - yNorm;
        if (d <= t0) {
          continue;
        }

        const u = smoothstep01((d - t0) * invSpan);
        const alphaOut = Math.pow(u, gammaAlpha);
        const aByte = Math.round(alphaOut * srcA);
        if (aByte <= 0) {
          continue;
        }

        out[idx] = fgByte;
        out[idx + 1] = fgByte;
        out[idx + 2] = fgByte;
        out[idx + 3] = aByte;
      }
    }

    return out;
  }

  if (preset === 'photo') {
    const windowRadius = computeWindowRadius(w, h);
    const blackFloor = 0.08 + 0.14 * ct;
    const invBlackSpan = 1 / (1 - blackFloor);
    // Reutilizamos un único Float64Array para R, G y B sin triplicar el pico de memoria en Safari iPadOS.
    const sharedSatBuffer = new Float64Array((w + 1) * (h + 1));
    const channels: readonly (0 | 1 | 2)[] = [0, 1, 2];

    for (const ch of channels) {
      const sat = buildChannelIntegralImageFromRgba(src, w, h, ch, sharedSatBuffer);
      for (let y = 0; y < h; y++) {
        const rowPixelStart = y * w * 4;
        for (let x = 0; x < w; x++) {
          const idx = rowPixelStart + x * 4;
          const srcA = src[idx + 3];
          if (srcA === 0) {
            continue;
          }

          const cPixel = src[idx + ch] * INV_255;
          const localBg = Math.max(getLocalMean(sat, x, y, windowRadius), MIN_LOCAL_BG);
          const cNorm = clamp01((cPixel / localBg - blackFloor) * invBlackSpan);
          out[idx + ch] = Math.round(cNorm * 255);
        }
      }
    }
  }

  // Extracción de canal alfa suave + desmezclado de fondo blanco (unblending) + adaptación HSL
  const isPhoto = preset === 'photo';
  const interiorSpan = Math.max(0.05, 0.95 - t1);

  for (let idx = 0; idx < byteLength; idx += 4) {
    const srcA = src[idx + 3];
    if (srcA === 0) {
      out[idx] = 0;
      out[idx + 1] = 0;
      out[idx + 2] = 0;
      out[idx + 3] = 0;
      continue;
    }

    let r: number;
    let g: number;
    let b: number;

    if (isPhoto) {
      r = out[idx] * INV_255;
      g = out[idx + 1] * INV_255;
      b = out[idx + 2] * INV_255;
    } else {
      r = src[idx] * INV_255;
      g = src[idx + 1] * INV_255;
      b = src[idx + 2] * INV_255;
    }

    const d = 1 - Math.min(r, g, b);
    if (d <= t0) {
      out[idx] = 0;
      out[idx + 1] = 0;
      out[idx + 2] = 0;
      out[idx + 3] = 0;
      continue;
    }

    const u = smoothstep01((d - t0) * invSpan);
    const alphaOut = Math.pow(u, gammaAlpha);
    const aByte = Math.round(alphaOut * srcA);
    if (aByte <= 0) {
      out[idx] = 0;
      out[idx + 1] = 0;
      out[idx + 2] = 0;
      out[idx + 3] = 0;
      continue;
    }

    // Descontaminación completa del velo blanco en bordes semitransparentes (d <= t1)
    // y transición suave a preservación de color interior en píxeles opacos (d > t1), sin clipping ni giro de H.
    const interiorBlend = smoothstep01((d - t1) / interiorSpan);
    const alphaUnblend = d + (1 - d) * interiorBlend;
    const invAlpha = 1 / alphaUnblend;
    const rf = clamp01(1 - (1 - r) * invAlpha);
    const gf = clamp01(1 - (1 - g) * invAlpha);
    const bf = clamp01(1 - (1 - b) * invAlpha);

    const [outR, outG, outB] = adaptForegroundColor(rf, gf, bf, targetTheme, ct);

    out[idx] = outR;
    out[idx + 1] = outG;
    out[idx + 2] = outB;
    out[idx + 3] = aByte;
  }

  return out;
}
