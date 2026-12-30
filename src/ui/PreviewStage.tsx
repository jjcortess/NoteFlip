import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import type { PreparedImage } from '../platform';
import { EyeCompareIcon } from './icons';
import type { PaperBackground } from './types';

interface PreviewStageProps {
  readonly prepared: PreparedImage;
  readonly background: PaperBackground;
  readonly onSelectBackground: (bg: PaperBackground) => void;
  readonly originalCanvasRef: RefObject<HTMLCanvasElement | null>;
  readonly processedCanvasRef: RefObject<HTMLCanvasElement | null>;
}

interface BackgroundOption {
  readonly id: PaperBackground;
  readonly label: string;
  readonly shortLabel: string;
  readonly swatchClass: string;
}

const BACKGROUND_OPTIONS: readonly BackgroundOption[] = [
  {
    id: 'dark-dotted',
    label: 'Papel oscuro punteado',
    shortLabel: 'Puntos',
    swatchClass: 'paper-dark-dotted border-white/25',
  },
  {
    id: 'dark-grid',
    label: 'Papel oscuro cuadriculado',
    shortLabel: 'Cuadrícula',
    swatchClass: 'paper-dark-grid border-white/25',
  },
  {
    id: 'light-plain',
    label: 'Papel blanco liso',
    shortLabel: 'Blanca',
    swatchClass: 'paper-light-plain border-zinc-400',
  },
  {
    id: 'checkerboard',
    label: 'Damero de transparencia',
    shortLabel: 'Damero',
    swatchClass: 'paper-checkerboard border-white/25',
  },
];

const PAPER_SURFACE_CLASS: Readonly<Record<PaperBackground, string>> = {
  'dark-dotted': 'paper-dark-dotted',
  'dark-grid': 'paper-dark-grid',
  'light-plain': 'paper-light-plain',
  checkerboard: 'paper-checkerboard',
};

export function PreviewStage({
  prepared,
  background,
  onSelectBackground,
  originalCanvasRef,
  processedCanvasRef,
}: PreviewStageProps) {
  const [isComparing, setIsComparing] = useState(false);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number } | null>(
    null,
  );

  // Resetear comparador al cambiar la imagen preparada
  useEffect(() => {
    setIsComparing(false);
  }, [prepared]);

  // Medir el área disponible del lienzo para ajustar ambos canvas al píxel exacto sin desbordar jamás
  useEffect(() => {
    const el = viewportRef.current;
    if (!el || typeof ResizeObserver === 'undefined') {
      return;
    }

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      setViewportSize({
        width: Math.max(1, Math.floor(rect.width)),
        height: Math.max(1, Math.floor(rect.height)),
      });
    };

    updateSize();
    const observer = new ResizeObserver(() => updateSize());
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const imgW = prepared.preview.width;
  const imgH = prepared.preview.height;

  let fittedStyle: { width?: string; height?: string; aspectRatio: string };
  if (viewportSize && viewportSize.width > 0 && viewportSize.height > 0) {
    const scale = Math.min(viewportSize.width / imgW, viewportSize.height / imgH, 1.35);
    const displayW = Math.max(1, Math.round(imgW * scale));
    const displayH = Math.max(1, Math.round(imgH * scale));
    fittedStyle = {
      width: `${displayW}px`,
      height: `${displayH}px`,
      aspectRatio: `${imgW} / ${imgH}`,
    };
  } else {
    fittedStyle = {
      aspectRatio: `${imgW} / ${imgH}`,
    };
  }

  const handleComparePointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Ignorar si el dispositivo sintético no soporta pointer capture
    }
    setIsComparing(true);
  };

  const stopComparing = () => {
    setIsComparing(false);
  };

  return (
    <section
      aria-label="Vista previa sobre papel simulado"
      className={`relative flex flex-1 min-h-0 min-w-0 flex-col overflow-hidden transition-colors duration-150 ${PAPER_SURFACE_CLASS[background]}`}
    >
      {/* Barra superior flotante: selector de 4 fondos simulados en 1 toque */}
      <div className="z-10 flex shrink-0 items-center justify-center px-3 pt-2.5 pb-1">
        <div
          role="radiogroup"
          aria-label="Fondo de papel simulado"
          className="inline-flex items-center gap-1 rounded-2xl border border-white/12 bg-[#1C1C1E]/90 p-1 shadow-lg backdrop-blur-md"
        >
          {BACKGROUND_OPTIONS.map((opt) => {
            const active = background === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={opt.label}
                title={opt.label}
                onClick={() => onSelectBackground(opt.id)}
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2.5 sm:px-3.5 text-xs font-medium transition cursor-pointer ${
                  active
                    ? 'bg-white/16 text-white shadow-sm ring-1 ring-white/20'
                    : 'text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-200'
                }`}
              >
                <span
                  className={`h-3.5 w-3.5 shrink-0 rounded-full border ${opt.swatchClass}`}
                  aria-hidden="true"
                />
                <span>{opt.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Área central del lienzo con alineación píxel a píxel entre procesado y original */}
      <div className="relative flex-1 min-h-0 min-w-0 p-3 sm:p-5">
        <div
          ref={viewportRef}
          className="flex h-full w-full items-center justify-center overflow-hidden"
        >
          <div
            style={fittedStyle}
            className="relative max-h-full max-w-full select-none"
          >
            {/* El canvas procesado dimensiona el contenedor ajustado */}
            <canvas
              ref={processedCanvasRef}
              className={`block h-full w-full transition-opacity duration-75 ${
                isComparing ? 'opacity-0' : 'opacity-100'
              }`}
            />
            {/* El canvas original se superpone exactamente en inset-0 sin salto de subpíxel */}
            <canvas
              ref={originalCanvasRef}
              className={`pointer-events-none absolute inset-0 block h-full w-full transition-opacity duration-75 ${
                isComparing ? 'opacity-100' : 'opacity-0'
              }`}
            />

            {isComparing && (
              <span className="pointer-events-none absolute top-2.5 left-2.5 rounded-lg bg-zinc-950/85 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-amber-300 ring-1 ring-amber-400/30 backdrop-blur-sm">
                Original
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Barra inferior flotante: botón Mantener pulsado para ver original */}
      <div className="z-10 flex shrink-0 items-center justify-center px-3 pt-1 pb-2.5">
        <button
          type="button"
          onPointerDown={handleComparePointerDown}
          onPointerUp={stopComparing}
          onPointerCancel={stopComparing}
          onLostPointerCapture={stopComparing}
          onPointerLeave={(e) => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) {
              stopComparing();
            }
          }}
          onContextMenu={(e) => e.preventDefault()}
          className={`no-touch-callout inline-flex min-h-[44px] items-center gap-2 rounded-2xl border px-4 py-2 text-xs sm:text-sm font-medium shadow-lg backdrop-blur-md transition cursor-pointer ${
            isComparing
              ? 'border-amber-400/50 bg-amber-400/20 text-amber-200 scale-[0.98]'
              : 'border-white/12 bg-[#1C1C1E]/90 text-zinc-200 hover:bg-[#252529]'
          }`}
        >
          <EyeCompareIcon className="h-4 w-4 shrink-0" />
          <span>
            {isComparing ? 'Viendo original…' : 'Mantener pulsado para ver original'}
          </span>
        </button>
      </div>
    </section>
  );
}
