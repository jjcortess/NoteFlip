export {
  isPlatformError,
  PlatformError,
  type ImageBuffer,
  type ImageDimensions,
  type PlatformAdapter,
  type PlatformErrorCode,
  type PreparedImage,
} from './types';

export {
  createWebPlatformAdapter,
  normalizePngFilename,
  webPlatformAdapter,
} from './webAdapter';

export {
  computeScaledDimensions,
  encodeBufferToPngBlob,
  EXPORT_MAX_EDGE,
  exportProcessedPngBlob,
  prepareImageFromBlob,
  PREVIEW_MAX_EDGE,
  processImageBuffer,
  releaseCanvas,
  renderBufferToCanvas,
} from './canvasBridge';
