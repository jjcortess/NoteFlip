export type PlatformErrorCode =
  | 'CLIPBOARD_UNSUPPORTED'
  | 'CLIPBOARD_PERMISSION_DENIED'
  | 'CLIPBOARD_READ_FAILED'
  | 'CLIPBOARD_WRITE_FAILED'
  | 'NO_IMAGE_IN_CLIPBOARD'
  | 'INVALID_IMAGE_DATA'
  | 'IMAGE_DECODE_FAILED'
  | 'IMAGE_EXPORT_FAILED';

export class PlatformError extends Error {
  public readonly code: PlatformErrorCode;

  constructor(code: PlatformErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'PlatformError';
    this.code = code;
  }
}

export function isPlatformError(error: unknown): error is PlatformError {
  return error instanceof PlatformError;
}

export interface PlatformAdapter {
  readImageFromClipboard(): Promise<Blob | null>;
  copyPngToClipboard(pngBlobPromise: Promise<Blob>): Promise<void>;
  downloadPng(blob: Blob, filename: string): void;
}

export interface ImageDimensions {
  readonly width: number;
  readonly height: number;
}

export interface ImageBuffer {
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
}

export interface PreparedImage {
  /** Blob original comprimido para exportación bajo demanda a resolución completa. */
  readonly sourceBlob: Blob;
  readonly originalWidth: number;
  readonly originalHeight: number;
  /** Buffer pre-escalado (<= 1400 px) listo para reprocesar a 60 fps al mover sliders. */
  readonly preview: ImageBuffer;
  /** Dimensiones objetivo de exportación (<= 3000 px, sin upscale). */
  readonly exportDimensions: ImageDimensions;
}

