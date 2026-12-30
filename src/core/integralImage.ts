import { perceptualLuminance01 } from './color';

const INV_255 = 1 / 255;
const INV_65025 = 1 / 65025;

export interface IntegralImage {
  /** Buffer de tamaño (width + 1) * (height + 1) con fila 0 y columna 0 en 0. */
  readonly data: Float64Array;
  readonly width: number;
  readonly height: number;
  readonly stride: number;
}

function prepareSatBuffer(
  width: number,
  height: number,
  reuseBuffer?: Float64Array,
): { data: Float64Array; stride: number } {
  const stride = width + 1;
  const requiredLength = stride * (height + 1);
  const data =
    reuseBuffer && reuseBuffer.length >= requiredLength
      ? reuseBuffer
      : new Float64Array(requiredLength);
  data.fill(0, 0, stride);
  return { data, stride };
}

/**
 * Construye una Tabla de Áreas Sumadas (Summed-Area Table) en O(W * H) usando Float64Array
 * para garantizar precisión exacta sin desbordamientos hasta 3000x3000 px.
 */
export function buildIntegralImage(
  values: ArrayLike<number>,
  width: number,
  height: number,
  reuseBuffer?: Float64Array,
): IntegralImage {
  if (width <= 0 || height <= 0 || !Number.isFinite(width) || !Number.isFinite(height)) {
    return { data: new Float64Array(0), width: 0, height: 0, stride: 0 };
  }

  const w = Math.floor(width);
  const h = Math.floor(height);
  if (w <= 0 || h <= 0) {
    return { data: new Float64Array(0), width: 0, height: 0, stride: 0 };
  }

  if (values.length < w * h) {
    throw new RangeError(
      `Values length (${values.length}) is smaller than required ${w * h} elements for ${w}x${h} integral image.`,
    );
  }

  const { data, stride } = prepareSatBuffer(w, h, reuseBuffer);

  for (let y = 0; y < h; y++) {
    let rowSum = 0;
    const srcRow = y * w;
    const prevSatRow = y * stride;
    const currSatRow = (y + 1) * stride;
    data[currSatRow] = 0;

    for (let x = 0; x < w; x++) {
      rowSum += values[srcRow + x];
      data[currSatRow + x + 1] = data[prevSatRow + x + 1] + rowSum;
    }
  }

  return { data, width: w, height: h, stride };
}

/**
 * Construye la SAT en O(W * H) directamente sobre un canal (R=0, G=1, B=2) de un buffer RGBA,
 * componiendo píxeles transparentes/semitransparentes sobre blanco (1.0) y reutilizando el Float64Array.
 */
export function buildChannelIntegralImageFromRgba(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  channelOffset: 0 | 1 | 2,
  reuseBuffer?: Float64Array,
): IntegralImage {
  const w = Math.floor(width);
  const h = Math.floor(height);
  if (w <= 0 || h <= 0) {
    return { data: new Float64Array(0), width: 0, height: 0, stride: 0 };
  }

  if (src.length < w * h * 4) {
    throw new RangeError(
      `RGBA buffer length (${src.length}) is smaller than required ${w * h * 4} bytes.`,
    );
  }

  const { data, stride } = prepareSatBuffer(w, h, reuseBuffer);

  for (let y = 0; y < h; y++) {
    let rowSum = 0;
    const rowPixelStart = y * w * 4;
    const prevSatRow = y * stride;
    const currSatRow = (y + 1) * stride;
    data[currSatRow] = 0;

    for (let x = 0; x < w; x++) {
      const idx = rowPixelStart + x * 4;
      const a = src[idx + 3];
      let cEff: number;
      if (a === 255) {
        cEff = src[idx + channelOffset] * INV_255;
      } else if (a === 0) {
        cEff = 1;
      } else {
        cEff = 1 - a * (255 - src[idx + channelOffset]) * INV_65025;
      }
      rowSum += cEff;
      data[currSatRow + x + 1] = data[prevSatRow + x + 1] + rowSum;
    }
  }

  return { data, width: w, height: h, stride };
}

/**
 * Construye la SAT de luminancia perceptual Rec. 709 en O(W * H) directamente desde RGBA,
 * componiendo píxeles transparentes/semitransparentes sobre blanco (1.0).
 */
export function buildLuminanceIntegralImageFromRgba(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  reuseBuffer?: Float64Array,
): IntegralImage {
  const w = Math.floor(width);
  const h = Math.floor(height);
  if (w <= 0 || h <= 0) {
    return { data: new Float64Array(0), width: 0, height: 0, stride: 0 };
  }

  if (src.length < w * h * 4) {
    throw new RangeError(
      `RGBA buffer length (${src.length}) is smaller than required ${w * h * 4} bytes.`,
    );
  }

  const { data, stride } = prepareSatBuffer(w, h, reuseBuffer);

  for (let y = 0; y < h; y++) {
    let rowSum = 0;
    const rowPixelStart = y * w * 4;
    const prevSatRow = y * stride;
    const currSatRow = (y + 1) * stride;
    data[currSatRow] = 0;

    for (let x = 0; x < w; x++) {
      const idx = rowPixelStart + x * 4;
      const a = src[idx + 3];
      let lum: number;
      if (a === 255) {
        lum = perceptualLuminance01(
          src[idx] * INV_255,
          src[idx + 1] * INV_255,
          src[idx + 2] * INV_255,
        );
      } else if (a === 0) {
        lum = 1;
      } else {
        const rEff = 1 - a * (255 - src[idx]) * INV_65025;
        const gEff = 1 - a * (255 - src[idx + 1]) * INV_65025;
        const bEff = 1 - a * (255 - src[idx + 2]) * INV_65025;
        lum = perceptualLuminance01(rEff, gEff, bEff);
      }
      rowSum += lum;
      data[currSatRow + x + 1] = data[prevSatRow + x + 1] + rowSum;
    }
  }

  return { data, width: w, height: h, stride };
}

/**
 * Calcula la media local en O(1) dentro de la ventana cuadrada [x - radius, x + radius] x [y - radius, y + radius],
 * recortando exactamente los límites en los bordes de la imagen.
 */
export function getLocalMean(
  sat: IntegralImage,
  x: number,
  y: number,
  radius: number,
): number {
  const { width, height, stride, data } = sat;
  if (width <= 0 || height <= 0) {
    return 0;
  }

  const r = radius > 0 ? Math.floor(radius) : 0;
  const cx = Math.max(0, Math.min(width - 1, Math.floor(x)));
  const cy = Math.max(0, Math.min(height - 1, Math.floor(y)));

  const x0 = Math.max(0, cx - r);
  const x1 = Math.min(width - 1, cx + r);
  const y0 = Math.max(0, cy - r);
  const y1 = Math.min(height - 1, cy + r);

  const count = (x1 - x0 + 1) * (y1 - y0 + 1);
  const row0 = y0 * stride;
  const row1 = (y1 + 1) * stride;
  const col0 = x0;
  const col1 = x1 + 1;

  const sum = data[row1 + col1] - data[row0 + col1] - data[row1 + col0] + data[row0 + col0];
  return sum / count;
}
