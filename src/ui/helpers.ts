import type { TargetTheme } from '../core';
import { isPlatformError, normalizePngFilename } from '../platform';
import type { PaperBackground } from './types';

/**
 * Sincroniza el fondo simulado al alternar entre Hoja Oscura y Hoja Clara,
 * respetando siempre el damero de transparencia si el usuario lo tiene activo.
 */
export function syncBackgroundWithTheme(
  currentBackground: PaperBackground,
  nextTheme: TargetTheme,
): PaperBackground {
  if (currentBackground === 'checkerboard') {
    return 'checkerboard';
  }
  return nextTheme === 'dark' ? 'dark-dotted' : 'light-plain';
}

/**
 * Construye un nombre de archivo PNG limpio acorde al tema destino.
 */
export function buildExportFilename(
  sourceFilename: string | null | undefined,
  targetTheme: TargetTheme,
): string {
  const suffix = targetTheme === 'dark' ? 'oscuro' : 'claro';
  if (!sourceFilename) {
    return `noteflip-${suffix}.png`;
  }

  const withoutExt = sourceFilename
    .trim()
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (withoutExt.length === 0) {
    return `noteflip-${suffix}.png`;
  }

  return normalizePngFilename(`${withoutExt}-${suffix}.png`);
}

/**
 * Traduce errores de plataforma en mensajes breves y accionables para el usuario en iPad/escritorio.
 */
export function getFriendlyPlatformMessage(
  error: unknown,
  context: 'paste' | 'copy' | 'load' | 'download',
): string {
  if (isPlatformError(error)) {
    switch (error.code) {
      case 'CLIPBOARD_PERMISSION_DENIED':
        return context === 'copy'
          ? 'El navegador bloqueó el acceso al portapapeles. Usa «Descargar» para guardar el PNG.'
          : 'Permiso al portapapeles denegado. Usa Cmd/Ctrl+V, arrastra la imagen o elige un archivo.';
      case 'CLIPBOARD_UNSUPPORTED':
        return context === 'copy'
          ? 'Este navegador no permite copiar PNG directamente. Usa «Descargar».'
          : 'Tu navegador no soporta lectura directa del portapapeles. Pega con Cmd/Ctrl+V o elige una foto.';
      case 'NO_IMAGE_IN_CLIPBOARD':
        return 'No hay ninguna imagen en el portapapeles. Copia una captura primero o elige un archivo.';
      case 'INVALID_IMAGE_DATA':
      case 'IMAGE_DECODE_FAILED':
        return 'No se pudo abrir la imagen seleccionada. Prueba con una captura PNG, JPEG o WebP.';
      case 'IMAGE_EXPORT_FAILED':
        return 'Ocurrió un problema al generar el PNG final. Inténtalo de nuevo.';
      case 'CLIPBOARD_WRITE_FAILED':
        return 'No se pudo copiar al portapapeles. Puedes guardar el resultado con «Descargar».';
      case 'CLIPBOARD_READ_FAILED':
        return 'No se pudo leer el portapapeles. Prueba con Cmd/Ctrl+V o selecciona el archivo.';
    }
  }

  if (context === 'copy') {
    return 'No se pudo copiar al portapapeles. Usa el botón «Descargar» como alternativa.';
  }
  if (context === 'paste') {
    return 'No se pudo pegar desde el portapapeles. Prueba con Cmd/Ctrl+V o elige una imagen.';
  }
  return 'Ocurrió un error inesperado al procesar la imagen.';
}

export function formatPercent(value01: number): string {
  return `${Math.round(Math.max(0, Math.min(1, value01)) * 100)}%`;
}
