import { afterEach, describe, expect, it, vi } from 'vitest';
import * as coreModule from '../core';
import {
  computeScaledDimensions,
  EXPORT_MAX_EDGE,
  exportProcessedPngBlob,
  PREVIEW_MAX_EDGE,
} from './canvasBridge';
import { isPlatformError, PlatformError, type PreparedImage } from './types';
import { createWebPlatformAdapter, normalizePngFilename } from './webAdapter';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('canvasBridge — computeScaledDimensions', () => {
  it('never upscales images smaller than or equal to maxEdge', () => {
    expect(computeScaledDimensions(800, 600, PREVIEW_MAX_EDGE)).toEqual({
      width: 800,
      height: 600,
    });
    expect(computeScaledDimensions(1400, 900, PREVIEW_MAX_EDGE)).toEqual({
      width: 1400,
      height: 900,
    });
  });

  it('scales landscape and portrait images proportionally to PREVIEW_MAX_EDGE and EXPORT_MAX_EDGE', () => {
    expect(computeScaledDimensions(4000, 3000, PREVIEW_MAX_EDGE)).toEqual({
      width: 1400,
      height: 1050,
    });
    expect(computeScaledDimensions(4000, 3000, EXPORT_MAX_EDGE)).toEqual({
      width: 3000,
      height: 2250,
    });
    expect(computeScaledDimensions(2400, 3600, PREVIEW_MAX_EDGE)).toEqual({
      width: 933,
      height: 1400,
    });
  });

  it('clamps extreme panoramic or narrow aspect ratios to at least 1 px per side', () => {
    expect(computeScaledDimensions(20_000, 2, PREVIEW_MAX_EDGE)).toEqual({
      width: 1400,
      height: 1,
    });
    expect(computeScaledDimensions(1, 15_000, PREVIEW_MAX_EDGE)).toEqual({
      width: 1,
      height: 1400,
    });
    expect(computeScaledDimensions(0.4, 0.4, PREVIEW_MAX_EDGE)).toEqual({
      width: 1,
      height: 1,
    });
  });

  it('throws PlatformError(INVALID_IMAGE_DATA) on non-positive or NaN inputs', () => {
    expect(() => computeScaledDimensions(0, 100, 1400)).toThrow(PlatformError);
    expect(() => computeScaledDimensions(100, -5, 1400)).toThrow(PlatformError);
    expect(() => computeScaledDimensions(Number.NaN, 100, 1400)).toThrow(PlatformError);
  });
});

describe('webAdapter — normalizePngFilename', () => {
  it('ensures .png suffix and handles empty strings', () => {
    expect(normalizePngFilename('')).toBe('noteflip.png');
    expect(normalizePngFilename('   ')).toBe('noteflip.png');
    expect(normalizePngFilename('apuntes-fisica')).toBe('apuntes-fisica.png');
    expect(normalizePngFilename('grafica.PNG')).toBe('grafica.PNG');
  });
});

describe('webAdapter — Safari iPadOS synchronous clipboard contract', () => {
  it('calls navigator.clipboard.write synchronously in the same call stack before pngBlobPromise resolves', async () => {
    let capturedItems: unknown[] = [];
    const writeMock = vi.fn((items: unknown[]) => {
      capturedItems = items;
      return Promise.resolve();
    });

    class MockClipboardItem {
      public readonly items: Record<string, unknown>;
      constructor(items: Record<string, unknown>) {
        this.items = items;
      }
    }

    vi.stubGlobal('navigator', {
      clipboard: { write: writeMock },
    });
    vi.stubGlobal('ClipboardItem', MockClipboardItem);

    let resolveBlob!: (blob: Blob) => void;
    let blobResolved = false;
    const deferredBlobPromise = new Promise<Blob>((resolve) => {
      resolveBlob = (b) => {
        blobResolved = true;
        resolve(b);
      };
    });

    const adapter = createWebPlatformAdapter();
    const copyOp = adapter.copyPngToClipboard(deferredBlobPromise);

    // Must already have invoked navigator.clipboard.write synchronously while deferredBlobPromise is still pending
    expect(blobResolved).toBe(false);
    expect(writeMock).toHaveBeenCalledTimes(1);
    expect(capturedItems).toHaveLength(1);
    expect((capturedItems[0] as MockClipboardItem).items['image/png']).toBe(
      deferredBlobPromise,
    );

    resolveBlob(new Blob(['png'], { type: 'image/png' }));
    await expect(copyOp).resolves.toBeUndefined();
  });

  it('catches synchronous exceptions and suppresses unhandled rejections on pngBlobPromise', async () => {
    class ThrowingClipboardItem {
      constructor() {
        throw new Error('Safari synthetic ClipboardItem failure');
      }
    }

    vi.stubGlobal('navigator', {
      clipboard: { write: vi.fn() },
    });
    vi.stubGlobal('ClipboardItem', ThrowingClipboardItem);

    let rejectBlob!: (reason?: unknown) => void;
    const failingBlobPromise = new Promise<Blob>((_, reject) => {
      rejectBlob = reject;
    });

    const adapter = createWebPlatformAdapter();
    const copyPromise = adapter.copyPngToClipboard(failingBlobPromise);

    // Reject the orphan blob promise after synchronous failure — must NOT cause unhandledRejection
    rejectBlob(new Error('Delayed encode failure'));

    await expect(copyPromise).rejects.toSatisfy(
      (err: unknown) => isPlatformError(err) && err.code === 'CLIPBOARD_WRITE_FAILED',
    );
  });

  it('maps rejected NotAllowedError from clipboard.write to CLIPBOARD_PERMISSION_DENIED', async () => {
    const deniedError = Object.assign(new Error('Denied'), { name: 'NotAllowedError' });
    class MockClipboardItem {
      public readonly items: Record<string, unknown>;
      constructor(items: Record<string, unknown>) {
        this.items = items;
      }
    }

    vi.stubGlobal('navigator', {
      clipboard: {
        write: vi.fn(() => Promise.reject(deniedError)),
      },
    });
    vi.stubGlobal('ClipboardItem', MockClipboardItem);

    const adapter = createWebPlatformAdapter();
    const blobPromise = Promise.resolve(new Blob(['png'], { type: 'image/png' }));

    await expect(adapter.copyPngToClipboard(blobPromise)).rejects.toSatisfy(
      (err: unknown) => isPlatformError(err) && err.code === 'CLIPBOARD_PERMISSION_DENIED',
    );
  });

  it('rejects with CLIPBOARD_UNSUPPORTED when ClipboardItem or clipboard.write is unavailable', async () => {
    vi.stubGlobal('navigator', {});
    const adapter = createWebPlatformAdapter();

    const rejectedBlob = Promise.reject(new Error('ignored'));
    await expect(adapter.copyPngToClipboard(rejectedBlob)).rejects.toSatisfy(
      (err: unknown) => isPlatformError(err) && err.code === 'CLIPBOARD_UNSUPPORTED',
    );
  });
});

describe('webAdapter — readImageFromClipboard', () => {
  it('prioritizes image/png over image/jpeg and non-image MIME types', async () => {
    const pngBlob = new Blob(['png-bytes'], { type: 'image/png' });
    const getTypeMock = vi.fn(async (mime: string) =>
      mime === 'image/png' ? pngBlob : new Blob(['other']),
    );

    vi.stubGlobal('navigator', {
      clipboard: {
        read: vi.fn(async () => [
          {
            types: ['text/plain', 'image/jpeg', 'image/png'],
            getType: getTypeMock,
          },
        ]),
      },
    });

    const adapter = createWebPlatformAdapter();
    const result = await adapter.readImageFromClipboard();
    expect(result).toBe(pngBlob);
    expect(getTypeMock).toHaveBeenCalledWith('image/png');
  });

  it('falls back to image/webp or generic image/* when image/png and image/jpeg are absent', async () => {
    const webpBlob = new Blob(['webp-bytes'], { type: 'image/webp' });
    const getTypeMock = vi.fn(async () => webpBlob);

    vi.stubGlobal('navigator', {
      clipboard: {
        read: vi.fn(async () => [
          {
            types: ['text/html', 'image/gif', 'image/webp'],
            getType: getTypeMock,
          },
        ]),
      },
    });

    const adapter = createWebPlatformAdapter();
    const result = await adapter.readImageFromClipboard();
    expect(result).toBe(webpBlob);
    expect(getTypeMock).toHaveBeenCalledWith('image/webp');
  });

  it('returns null when clipboard contains no image items or throws NotFoundError, and maps NotAllowedError', async () => {
    vi.stubGlobal('navigator', {
      clipboard: {
        read: vi.fn(async () => [
          {
            types: ['text/plain', 'text/html'],
            getType: vi.fn(),
          },
        ]),
      },
    });

    const adapter = createWebPlatformAdapter();
    await expect(adapter.readImageFromClipboard()).resolves.toBeNull();

    const notFoundError = Object.assign(new Error('Empty'), { name: 'NotFoundError' });
    vi.stubGlobal('navigator', {
      clipboard: {
        read: vi.fn(async () => {
          throw notFoundError;
        }),
      },
    });
    await expect(adapter.readImageFromClipboard()).resolves.toBeNull();

    const deniedError = Object.assign(new Error('Denied'), { name: 'NotAllowedError' });
    vi.stubGlobal('navigator', {
      clipboard: {
        read: vi.fn(async () => {
          throw deniedError;
        }),
      },
    });
    await expect(adapter.readImageFromClipboard()).rejects.toSatisfy(
      (err: unknown) => isPlatformError(err) && err.code === 'CLIPBOARD_PERMISSION_DENIED',
    );
  });
});

describe('canvasBridge — exportProcessedPngBlob zero-delay microtask deferral', () => {
  it('returns Promise<Blob> in 0 ms before invoking processImage in the fast-path', async () => {
    const processSpy = vi.spyOn(coreModule, 'processImage');
    const tinyBuffer = {
      data: new Uint8ClampedArray([0, 0, 0, 255]),
      width: 1,
      height: 1,
    };
    const prepared: PreparedImage = {
      sourceBlob: new Blob(['x'], { type: 'image/png' }),
      originalWidth: 1,
      originalHeight: 1,
      preview: tinyBuffer,
      exportDimensions: { width: 1, height: 1 },
    };

    const exportPromise = exportProcessedPngBlob(prepared);
    // Right after synchronous return, processImage must NOT have executed yet
    expect(processSpy).not.toHaveBeenCalled();

    // In pure Node without DOM document, encodeBufferToPngBlob rejects after processImage runs in microtask
    await expect(exportPromise).rejects.toSatisfy(
      (err: unknown) => isPlatformError(err) && err.code === 'IMAGE_DECODE_FAILED',
    );
    expect(processSpy).toHaveBeenCalledTimes(1);
  });
});
