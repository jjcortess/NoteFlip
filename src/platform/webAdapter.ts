import {
  isPlatformError,
  PlatformError,
  type PlatformAdapter,
  type PlatformErrorCode,
} from './types';

const PREFERRED_IMAGE_MIMES: readonly string[] = [
  'image/png',
  'image/jpeg',
  'image/webp',
];

/** Margen amplio para que la hoja nativa de confirmación de descarga en Safari iPadOS no pierda el Object URL. */
const OBJECT_URL_REVOKE_DELAY_MS = 15_000;

function getDomExceptionName(error: unknown): string {
  if (error && typeof error === 'object' && 'name' in error && typeof error.name === 'string') {
    return error.name;
  }
  return '';
}

function isPermissionDeniedError(error: unknown): boolean {
  const name = getDomExceptionName(error);
  return name === 'NotAllowedError' || name === 'SecurityError';
}

function toPlatformError(
  error: unknown,
  fallbackCode: PlatformErrorCode,
  fallbackMessage: string,
): PlatformError {
  if (isPlatformError(error)) {
    return error;
  }
  if (isPermissionDeniedError(error)) {
    return new PlatformError(
      'CLIPBOARD_PERMISSION_DENIED',
      'Permiso de acceso al portapapeles denegado por el navegador.',
      { cause: error },
    );
  }
  return new PlatformError(fallbackCode, fallbackMessage, { cause: error });
}

function selectPreferredImageMime(types: readonly string[]): string | null {
  for (const preferred of PREFERRED_IMAGE_MIMES) {
    if (types.includes(preferred)) {
      return preferred;
    }
  }
  for (const mime of types) {
    if (mime.startsWith('image/')) {
      return mime;
    }
  }
  return null;
}

export function normalizePngFilename(filename: string): string {
  const trimmed = filename.trim();
  if (trimmed.length === 0) {
    return 'noteflip.png';
  }
  if (trimmed.toLowerCase().endsWith('.png')) {
    return trimmed;
  }
  return `${trimmed}.png`;
}

export function createWebPlatformAdapter(): PlatformAdapter {
  return {
    async readImageFromClipboard(): Promise<Blob | null> {
      if (
        typeof navigator === 'undefined' ||
        !navigator.clipboard ||
        typeof navigator.clipboard.read !== 'function'
      ) {
        throw new PlatformError(
          'CLIPBOARD_UNSUPPORTED',
          'La lectura directa del portapapeles no está soportada en este navegador.',
        );
      }

      let items: ClipboardItems;
      try {
        items = await navigator.clipboard.read();
      } catch (err: unknown) {
        const name = getDomExceptionName(err);
        if (name === 'NotFoundError' || name === 'DataError') {
          return null;
        }
        throw toPlatformError(
          err,
          'CLIPBOARD_READ_FAILED',
          'No se pudo leer el contenido del portapapeles.',
        );
      }

      for (const item of items) {
        const matchedMime = selectPreferredImageMime(item.types);
        if (matchedMime) {
          try {
            return await item.getType(matchedMime);
          } catch (err: unknown) {
            throw toPlatformError(
              err,
              'CLIPBOARD_READ_FAILED',
              'No se pudo extraer la imagen del portapapeles.',
            );
          }
        }
      }

      return null;
    },

    // Crítico para Safari iPadOS/iOS: función NO async para garantizar que new ClipboardItem({ 'image/png': pngBlobPromise })
    // y navigator.clipboard.write([item]) se ejecuten de forma estrictamente síncrona en el mismo call stack del clic.
    copyPngToClipboard(pngBlobPromise: Promise<Blob>): Promise<void> {
      if (
        typeof navigator === 'undefined' ||
        !navigator.clipboard ||
        typeof navigator.clipboard.write !== 'function' ||
        typeof ClipboardItem === 'undefined'
      ) {
        pngBlobPromise.catch(() => {});
        return Promise.reject(
          new PlatformError(
            'CLIPBOARD_UNSUPPORTED',
            'La escritura de imágenes en el portapapeles no está soportada en este navegador.',
          ),
        );
      }

      try {
        const item = new ClipboardItem({ 'image/png': pngBlobPromise });
        return navigator.clipboard.write([item]).catch((err: unknown) => {
          throw toPlatformError(
            err,
            'CLIPBOARD_WRITE_FAILED',
            'No se pudo copiar la imagen PNG al portapapeles.',
          );
        });
      } catch (err: unknown) {
        pngBlobPromise.catch(() => {});
        return Promise.reject(
          toPlatformError(
            err,
            'CLIPBOARD_WRITE_FAILED',
            'Error al iniciar el copiado de la imagen PNG al portapapeles.',
          ),
        );
      }
    },

    downloadPng(blob: Blob, filename: string): void {
      if (typeof document === 'undefined' || typeof URL === 'undefined') {
        throw new PlatformError(
          'IMAGE_EXPORT_FAILED',
          'La descarga de archivos no está disponible en este entorno.',
        );
      }

      const safeFilename = normalizePngFilename(filename);
      const objectUrl = URL.createObjectURL(blob);

      try {
        const anchor = document.createElement('a');
        anchor.href = objectUrl;
        anchor.download = safeFilename;
        anchor.rel = 'noopener';
        anchor.style.display = 'none';
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
      } finally {
        setTimeout(() => {
          URL.revokeObjectURL(objectUrl);
        }, OBJECT_URL_REVOKE_DELAY_MS);
      }
    },
  };
}

export const webPlatformAdapter: PlatformAdapter = createWebPlatformAdapter();
