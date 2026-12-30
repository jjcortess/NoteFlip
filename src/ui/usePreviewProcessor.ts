import { useEffect, useRef, type RefObject } from 'react';
import type { ProcessOptions } from '../core';
import {
  processImageBuffer,
  releaseCanvas,
  renderBufferToCanvas,
  type PreparedImage,
} from '../platform';

const SLIDER_DEBOUNCE_MS = 16;

/**
 * Mantiene sincronizados el `<canvas>` original y el `<canvas>` procesado sobre `prepared.preview` (<= 1400 px),
 * usando requestAnimationFrame + debounce ligero en sliders para sostener 60 fps sin encolar frames
 * y liberando memoria de canvas al limpiar o desmontar.
 */
export function usePreviewProcessor(
  prepared: PreparedImage | null,
  options: ProcessOptions,
  originalCanvasRef: RefObject<HTMLCanvasElement | null>,
  processedCanvasRef: RefObject<HTMLCanvasElement | null>,
): void {
  const latestOptionsRef = useRef<ProcessOptions>(options);
  latestOptionsRef.current = options;

  const prevPreparedRef = useRef<PreparedImage | null>(null);
  const prevPresetRef = useRef(options.preset);
  const prevThemeRef = useRef(options.targetTheme);

  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafIdRef = useRef<number | null>(null);

  const cancelPendingWork = () => {
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  };

  // Pintar el canvas original una única vez por cada imagen cargada y liberar al pasar a null
  useEffect(() => {
    if (!prepared) {
      cancelPendingWork();
      if (originalCanvasRef.current) {
        releaseCanvas(originalCanvasRef.current);
      }
      if (processedCanvasRef.current) {
        releaseCanvas(processedCanvasRef.current);
      }
      return;
    }

    if (originalCanvasRef.current) {
      renderBufferToCanvas(originalCanvasRef.current, prepared.preview);
    }
  }, [prepared, originalCanvasRef, processedCanvasRef]);

  // Reprocesar vista previa (inmediato al cargar imagen o cambiar preset/tema; debounce ligero al mover sliders)
  useEffect(() => {
    if (!prepared) {
      prevPreparedRef.current = null;
      return;
    }

    const isImmediateChange =
      prevPreparedRef.current !== prepared ||
      prevPresetRef.current !== options.preset ||
      prevThemeRef.current !== options.targetTheme;

    prevPreparedRef.current = prepared;
    prevPresetRef.current = options.preset;
    prevThemeRef.current = options.targetTheme;

    cancelPendingWork();

    const scheduleRenderFrame = () => {
      rafIdRef.current = requestAnimationFrame(() => {
        rafIdRef.current = null;
        const targetCanvas = processedCanvasRef.current;
        if (!targetCanvas) {
          return;
        }
        const processed = processImageBuffer(prepared.preview, latestOptionsRef.current);
        renderBufferToCanvas(targetCanvas, processed);
      });
    };

    if (isImmediateChange) {
      scheduleRenderFrame();
    } else {
      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        scheduleRenderFrame();
      }, SLIDER_DEBOUNCE_MS);
    }

    return () => {
      cancelPendingWork();
    };
  }, [prepared, options, processedCanvasRef]);

  // Liberación determinista al desmontar el componente
  useEffect(() => {
    const origEl = originalCanvasRef.current;
    const procEl = processedCanvasRef.current;
    return () => {
      cancelPendingWork();
      if (origEl) {
        releaseCanvas(origEl);
      }
      if (procEl) {
        releaseCanvas(procEl);
      }
    };
  }, [originalCanvasRef, processedCanvasRef]);
}
