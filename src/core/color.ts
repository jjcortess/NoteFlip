const EPSILON = 1e-10;
const INV_255 = 1 / 255;

/**
 * Restringe un número al intervalo cerrado [0, 1], devolviendo 0 ante NaN.
 */
export function clamp01(value: number): number {
  if (Number.isNaN(value) || value <= 0) {
    return 0;
  }
  if (value >= 1) {
    return 1;
  }
  return value;
}

/**
 * Luminancia perceptual Rec. 709 para canales normalizados en [0, 1].
 */
export function perceptualLuminance01(r01: number, g01: number, b01: number): number {
  return clamp01(0.2126 * clamp01(r01) + 0.7152 * clamp01(g01) + 0.0722 * clamp01(b01));
}

/**
 * Luminancia perceptual Rec. 709 para canales RGB en [0, 255], normalizada a [0, 1].
 */
export function perceptualLuminance(r: number, g: number, b: number): number {
  return perceptualLuminance01(r * INV_255, g * INV_255, b * INV_255);
}

/**
 * Convierte RGB en [0, 255] a HSL con h en [0, 1), s en [0, 1] y l en [0, 1].
 * Libre de NaN en bordes acromáticos (s = 0, l = 0, l = 1).
 */
export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = clamp01(r * INV_255);
  const gn = clamp01(g * INV_255);
  const bn = clamp01(b * INV_255);

  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const l = clamp01(0.5 * (max + min));

  if (delta <= EPSILON) {
    return [0, 0, l];
  }

  const denom = 1 - Math.abs(2 * l - 1);
  if (denom <= EPSILON) {
    return [0, 0, l];
  }

  const s = clamp01(delta / denom);

  let h: number;
  if (max === rn) {
    h = ((gn - bn) / delta) % 6;
    if (h < 0) {
      h += 6;
    }
  } else if (max === gn) {
    h = (bn - rn) / delta + 2;
  } else {
    h = (rn - gn) / delta + 4;
  }

  h /= 6;
  if (!Number.isFinite(h) || h < 0 || h >= 1) {
    h = 0;
  }

  return [h, s, l];
}

/**
 * Convierte HSL (h en cualquier rango cíclico mod 1, s en [0, 1], l en [0, 1])
 * a enteros RGB redondeados en [0, 255].
 */
export function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = Number.isFinite(h) ? (((h % 1) + 1) % 1) : 0;
  const sn = clamp01(s);
  const ln = clamp01(l);

  if (sn <= EPSILON) {
    const v = Math.round(ln * 255);
    return [v, v, v];
  }

  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const hp = hn * 6;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  const m = ln - 0.5 * c;

  let r1: number;
  let g1: number;
  let b1: number;

  if (hp < 1) {
    r1 = c;
    g1 = x;
    b1 = 0;
  } else if (hp < 2) {
    r1 = x;
    g1 = c;
    b1 = 0;
  } else if (hp < 3) {
    r1 = 0;
    g1 = c;
    b1 = x;
  } else if (hp < 4) {
    r1 = 0;
    g1 = x;
    b1 = c;
  } else if (hp < 5) {
    r1 = x;
    g1 = 0;
    b1 = c;
  } else {
    r1 = c;
    g1 = 0;
    b1 = x;
  }

  return [
    Math.round(clamp01(r1 + m) * 255),
    Math.round(clamp01(g1 + m) * 255),
    Math.round(clamp01(b1 + m) * 255),
  ];
}
