import { DEFAULT_PROCESS_OPTIONS, processImage, type ProcessOptions } from '../core';
import {
  PlatformError,
  type ImageBuffer,
  type ImageDimensions,
  type PreparedImage,
} from './types';

export const PREVIEW_MAX_EDGE = 1400;
export const EXPORT_MAX_EDGE = 3000;

interface DecodedImageHandle {
  readonly width: number;
  readonly height: number;
  drawTo(ctx: CanvasRenderingContext2D, targetWidth: number, targetHeight: number): void;
  close(): void;
}

/**
 * Libera inmediatamente la superficie IOSurface/GPU asociada a un canvas temporal en Safari iPadOS.
 */
export function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

/**
 * Calcula dimensiones escaladas proporcionalmente sin reescalar nunca hacia arriba (no upscale),
 * garantizando al menos 1 px por lado para imágenes muy panorámicas o estrechas.
 */
export function computeScaledDimensions(
  width: number,
  height: number,
  maxEdge: number,
): ImageDimensions {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    !Number.isFinite(maxEdge) ||
    width <= 0 ||
    height <= 0 ||
    maxEdge <= 0
  ) {
    throw new PlatformError(
      'INVALID_IMAGE_DATA',
      `Dimensiones de imagen inválidas (${width}x${height}, límite ${maxEdge}).`,
    );
  }

  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const limit = Math.max(1, Math.round(maxEdge));
  const longestEdge = Math.max(w, h);

  if (longestEdge <= limit) {
    return { width: w, height: h };
  }

  const scale = limit / longestEdge;
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
  };
}

function create2dCanvas(
  width: number,
  height: number,
  willReadFrequently = false,
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  if (typeof document === 'undefined') {
    throw new PlatformError(
      'IMAGE_DECODE_FAILED',
      'Canvas 2D no está disponible fuera del navegador.',
    );
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', willReadFrequently ? { willReadFrequently: true } : undefined);
  if (!ctx) {
    releaseCanvas(canvas);
    throw new PlatformError(
      'IMAGE_DECODE_FAILED',
      'No se pudo inicializar el contexto 2D de Canvas.',
    );
  }
  return { canvas, ctx };
}

async function decodeWithHtmlImage(blob: Blob): Promise<DecodedImageHandle> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.decoding = 'async';
      element.onload = () => resolve(element);
      element.onerror = () =>
        reject(
          new PlatformError(
            'IMAGE_DECODE_FAILED',
            'El navegador no pudo decodificar el archivo de imagen.',
          ),
        );
      element.src = objectUrl;
    });

    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (width <= 0 || height <= 0) {
      img.src = '';
      throw new PlatformError(
        'INVALID_IMAGE_DATA',
        'La imagen decodificada tiene dimensiones vacías.',
      );
    }

    return {
      width,
      height,
      drawTo(ctx, targetWidth, targetHeight) {
        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
      },
      close() {
        img.src = '';
        URL.revokeObjectURL(objectUrl);
      },
    };
  } catch (err: unknown) {
    URL.revokeObjectURL(objectUrl);
    if (err instanceof PlatformError) {
      throw err;
    }
    throw new PlatformError(
      'IMAGE_DECODE_FAILED',
      'No se pudo cargar la imagen seleccionada.',
      { cause: err },
    );
  }
}

async function decodeImageSource(blob: Blob): Promise<DecodedImageHandle> {
  if (!blob || blob.size <= 0) {
    throw new PlatformError('INVALID_IMAGE_DATA', 'El archivo de imagen está vacío.');
  }

  if (typeof createImageBitmap === 'function') {
    try {
      let bitmap: ImageBitmap;
      try {
        bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      } catch (err: unknown) {
        // Fallback si una versión antigua del navegador no acepta el diccionario de opciones
        if (err instanceof TypeError) {
          bitmap = await createImageBitmap(blob);
        } else {
          throw err;
        }
      }

      if (bitmap.width <= 0 || bitmap.height <= 0) {
        bitmap.close();
        throw new PlatformError(
          'INVALID_IMAGE_DATA',
          'La imagen decodificada tiene dimensiones vacías.',
        );
      }

      return {
        width: bitmap.width,
        height: bitmap.height,
        drawTo(ctx, targetWidth, targetHeight) {
          ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
        },
        close() {
          bitmap.close();
        },
      };
    } catch (err: unknown) {
      if (err instanceof PlatformError && err.code === 'INVALID_IMAGE_DATA') {
        throw err;
      }
      // Si createImageBitmap falla (p. ej. ciertos SVGs o formatos en WebKit), intentar HTMLImageElement
    }
  }

  return decodeWithHtmlImage(blob);
}

function rasterizeHandleToBuffer(
  handle: DecodedImageHandle,
  targetDimensions: ImageDimensions,
): ImageBuffer {
  const { width, height } = targetDimensions;
  const { canvas, ctx } = create2dCanvas(width, height, true);

  try {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, width, height);
    handle.drawTo(ctx, width, height);
    const imageData = ctx.getImageData(0, 0, width, height);
    // Copiamos los bytes para desvincularlos completamente del backing store del canvas antes de liberarlo.
    return {
      data: new Uint8ClampedArray(imageData.data),
      width,
      height,
    };
  } finally {
    releaseCanvas(canvas);
  }
}

/**
 * Decodifica un Blob/File respetando orientación EXIF, extrae el buffer reutilizable de vista previa
 * (<= 1400 px) y libera de inmediato el ImageBitmap y el canvas temporal.
 */
export async function prepareImageFromBlob(
  blob: Blob,
  previewMaxEdge: number = PREVIEW_MAX_EDGE,
  exportMaxEdge: number = EXPORT_MAX_EDGE,
): Promise<PreparedImage> {
  const handle = await decodeImageSource(blob);
  try {
    const originalWidth = handle.width;
    const originalHeight = handle.height;
    const previewDims = computeScaledDimensions(originalWidth, originalHeight, previewMaxEdge);
    const exportDimensions = computeScaledDimensions(originalWidth, originalHeight, exportMaxEdge);
    const preview = rasterizeHandleToBuffer(handle, previewDims);

    return {
      sourceBlob: blob,
      originalWidth,
      originalHeight,
      preview,
      exportDimensions,
    };
  } finally {
    handle.close();
  }
}

/**
 * Ejecuta el motor puro `processImage` sobre un `ImageBuffer` sin mutarlo.
 */
export function processImageBuffer(
  buffer: ImageBuffer,
  options: ProcessOptions = DEFAULT_PROCESS_OPTIONS,
): ImageBuffer {
  return {
    data: processImage(buffer.data, buffer.width, buffer.height, options),
    width: buffer.width,
    height: buffer.height,
  };
}

/**
 * Vuelca un `ImageBuffer` en un `HTMLCanvasElement` destino, reasignando dimensiones solo si cambian.
 */
export function renderBufferToCanvas(canvas: HTMLCanvasElement, buffer: ImageBuffer): void {
  const { width, height, data } = buffer;
  if (width <= 0 || height <= 0) {
    return;
  }

  if (canvas.width !== width) {
    canvas.width = width;
  }
  if (canvas.height !== height) {
    canvas.height = height;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new PlatformError(
      'IMAGE_EXPORT_FAILED',
      'No se pudo obtener el contexto 2D para renderizar la vista previa.',
    );
  }

  const imageData = ctx.createImageData(width, height);
  imageData.data.set(data);
  ctx.putImageData(imageData, 0, 0);
}

/**
 * Codifica un `ImageBuffer` RGBA a un `Blob` en formato `image/png` y libera el canvas temporal.
 */
export async function encodeBufferToPngBlob(buffer: ImageBuffer): Promise<Blob> {
  if (buffer.width <= 0 || buffer.height <= 0) {
    throw new PlatformError(
      'INVALID_IMAGE_DATA',
      'No se puede exportar una imagen con dimensiones vacías.',
    );
  }

  const { canvas, ctx } = create2dCanvas(buffer.width, buffer.height, false);
  try {
    const imageData = ctx.createImageData(buffer.width, buffer.height);
    imageData.data.set(buffer.data);
    ctx.putImageData(imageData, 0, 0);

    const pngBlob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/png');
    });

    if (!pngBlob) {
      throw new PlatformError(
        'IMAGE_EXPORT_FAILED',
        'El navegador devolvió un Blob nulo al codificar el PNG.',
      );
    }

    return pngBlob;
  } finally {
    releaseCanvas(canvas);
  }
}

/**
 * Procesa la imagen a resolución de exportación (<= 3000 px) y devuelve la `Promise<Blob>` en 0 ms
 * para poder entregarse síncronamente a `copyPngToClipboard(...)` en Safari iPadOS.
 */
export async function exportProcessedPngBlob(
  prepared: PreparedImage,
  options: ProcessOptions = DEFAULT_PROCESS_OPTIONS,
): Promise<Blob> {
  // Garantiza devolver la Promise<Blob> inmediatamente (0 ms de bloqueo en el gesto de clic)
  // antes de ejecutar el procesado matemático en el fast-path.
  await Promise.resolve();

  const canReusePreview =
    prepared.preview.width === prepared.exportDimensions.width &&
    prepared.preview.height === prepared.exportDimensions.height;

  let sourceBuffer: ImageBuffer;
  if (canReusePreview) {
    sourceBuffer = prepared.preview;
  } else {
    const handle = await decodeImageSource(prepared.sourceBlob);
    try {
      sourceBuffer = rasterizeHandleToBuffer(handle, prepared.exportDimensions);
    } finally {
      handle.close();
    }
  }

  const processed = processImageBuffer(sourceBuffer, options);
  return encodeBufferToPngBlob(processed);
}

