import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import {
  DEFAULT_PROCESS_OPTIONS,
  PRESET_DEFAULTS,
  type PresetMode,
  type ProcessOptions,
  type TargetTheme,
} from '../core';
import {
  exportProcessedPngBlob,
  prepareImageFromBlob,
  webPlatformAdapter,
  type PreparedImage,
} from '../platform';
import { ControlsPanel } from './ControlsPanel';
import { EmptyState } from './EmptyState';
import {
  buildExportFilename,
  getFriendlyPlatformMessage,
  syncBackgroundWithTheme,
} from './helpers';
import { PhotoUploadIcon, TrashClearIcon } from './icons';
import { PreviewStage } from './PreviewStage';
import type { CopyStatus, PaperBackground, UiNotice } from './types';
import { usePreviewProcessor } from './usePreviewProcessor';

const COPY_FEEDBACK_RESET_MS = 2200;
const NOTICE_AUTO_DISMISS_MS = 5000;

function extractImageFileFromDataTransfer(dataTransfer: DataTransfer | null): File | null {
  if (!dataTransfer) {
    return null;
  }

  if (dataTransfer.items) {
    for (let i = 0; i < dataTransfer.items.length; i++) {
      const item = dataTransfer.items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          return file;
        }
      }
    }
  }

  if (dataTransfer.files) {
    for (let i = 0; i < dataTransfer.files.length; i++) {
      const file = dataTransfer.files[i];
      if (
        file.type.startsWith('image/') ||
        /\.(png|jpe?g|webp|gif|bmp|svg|heic|heif|avif)$/i.test(file.name)
      ) {
        return file;
      }
    }
  }

  return null;
}

export function App() {
  const [prepared, setPrepared] = useState<PreparedImage | null>(null);
  const [sourceFilename, setSourceFilename] = useState<string | null>(null);
  const [isLoadingImage, setIsLoadingImage] = useState(false);
  const [options, setOptions] = useState<ProcessOptions>(DEFAULT_PROCESS_OPTIONS);
  const [background, setBackground] = useState<PaperBackground>('dark-dotted');
  const [copyStatus, setCopyStatus] = useState<CopyStatus>('idle');
  const [isDownloading, setIsDownloading] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [notice, setNotice] = useState<UiNotice | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const originalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const processedCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const loadVersionRef = useRef(0);
  const dragDepthRef = useRef(0);
  const copyResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  usePreviewProcessor(prepared, options, originalCanvasRef, processedCanvasRef);

  const clearCopyTimer = useCallback(() => {
    if (copyResetTimerRef.current !== null) {
      clearTimeout(copyResetTimerRef.current);
      copyResetTimerRef.current = null;
    }
  }, []);

  const showNotice = useCallback((kind: UiNotice['kind'], message: string) => {
    if (noticeTimerRef.current !== null) {
      clearTimeout(noticeTimerRef.current);
    }
    setNotice({ kind, message });
    noticeTimerRef.current = setTimeout(() => {
      noticeTimerRef.current = null;
      setNotice(null);
    }, NOTICE_AUTO_DISMISS_MS);
  }, []);

  // Resetear copyStatus automáticamente en cuanto cambien options o prepared
  useEffect(() => {
    clearCopyTimer();
    setCopyStatus('idle');
  }, [options, prepared, clearCopyTimer]);

  useEffect(() => {
    return () => {
      clearCopyTimer();
      if (noticeTimerRef.current !== null) {
        clearTimeout(noticeTimerRef.current);
      }
    };
  }, [clearCopyTimer]);

  const loadImageBlob = useCallback(
    async (blob: Blob, filename: string | null = null) => {
      const requestId = ++loadVersionRef.current;
      setIsLoadingImage(true);
      setNotice(null);

      try {
        const nextPrepared = await prepareImageFromBlob(blob);
        if (loadVersionRef.current !== requestId) {
          return;
        }
        setPrepared(nextPrepared);
        setSourceFilename(filename);
      } catch (err: unknown) {
        if (loadVersionRef.current !== requestId) {
          return;
        }
        showNotice('error', getFriendlyPlatformMessage(err, 'load'));
      } finally {
        if (loadVersionRef.current === requestId) {
          setIsLoadingImage(false);
        }
      }
    },
    [showNotice],
  );

  // Listener global de Cmd/Ctrl+V activo tanto en estado vacío como con imagen cargada
  useEffect(() => {
    const handleWindowPaste = (event: ClipboardEvent) => {
      const imageFile = extractImageFileFromDataTransfer(event.clipboardData);
      if (!imageFile) {
        return;
      }
      event.preventDefault();
      void loadImageBlob(imageFile, imageFile.name || null);
    };

    window.addEventListener('paste', handleWindowPaste);
    return () => window.removeEventListener('paste', handleWindowPaste);
  }, [loadImageBlob]);

  const handlePasteButton = async () => {
    setNotice(null);
    try {
      const blob = await webPlatformAdapter.readImageFromClipboard();
      if (!blob) {
        showNotice(
          'info',
          'No hay ninguna imagen en el portapapeles. Copia una captura o usa «Elegir foto o archivo».',
        );
        return;
      }
      await loadImageBlob(blob, null);
    } catch (err: unknown) {
      showNotice('error', getFriendlyPlatformMessage(err, 'paste'));
    }
  };

  const handleOpenFilePicker = () => {
    fileInputRef.current?.click();
  };

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0] ?? null;
    // Resetear siempre el valor para permitir volver a abrir el mismo archivo tras limpiar
    event.currentTarget.value = '';
    if (!file) {
      return;
    }
    void loadImageBlob(file, file.name);
  };

  const handleClearImage = () => {
    loadVersionRef.current++;
    setPrepared(null);
    setSourceFilename(null);
    setIsLoadingImage(false);
    setNotice(null);
  };

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragDepthRef.current += 1;
    if (event.dataTransfer?.types.includes('Files')) {
      setIsDraggingOver(true);
    }
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'copy';
    }
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDraggingOver(false);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragDepthRef.current = 0;
    setIsDraggingOver(false);

    const file = extractImageFileFromDataTransfer(event.dataTransfer);
    if (!file) {
      showNotice('error', 'El archivo soltado no parece ser una imagen compatible.');
      return;
    }
    void loadImageBlob(file, file.name);
  };

  const handleSelectTheme = (targetTheme: TargetTheme) => {
    setOptions((prev) => ({ ...prev, targetTheme }));
    setBackground((prevBg) => syncBackgroundWithTheme(prevBg, targetTheme));
  };

  const handleSelectPreset = (preset: PresetMode) => {
    const presetDefaults = PRESET_DEFAULTS[preset];
    setOptions((prev) => ({
      ...prev,
      preset,
      threshold: presetDefaults.threshold,
      contrast: presetDefaults.contrast,
    }));
  };

  const handleChangeThreshold = (threshold: number) => {
    setOptions((prev) => ({ ...prev, threshold }));
  };

  const handleChangeContrast = (contrast: number) => {
    setOptions((prev) => ({ ...prev, contrast }));
  };

  const handleResetSliders = () => {
    const presetDefaults = PRESET_DEFAULTS[options.preset];
    setOptions((prev) => ({
      ...prev,
      threshold: presetDefaults.threshold,
      contrast: presetDefaults.contrast,
    }));
  };

  // Regla crítica Safari iPadOS/iOS: pasar Promise<Blob> directamente a copyPngToClipboard
  // de forma estrictamente síncrona en el mismo call stack del clic, sin ningún await previo.
  const handleCopyPng = () => {
    if (!prepared || copyStatus === 'copying') {
      return;
    }

    const pngBlobPromise = exportProcessedPngBlob(prepared, options);
    const clipboardPromise = webPlatformAdapter.copyPngToClipboard(pngBlobPromise);

    clearCopyTimer();
    setCopyStatus('copying');
    setNotice(null);

    clipboardPromise
      .then(() => {
        setCopyStatus('copied');
        copyResetTimerRef.current = setTimeout(() => {
          copyResetTimerRef.current = null;
          setCopyStatus('idle');
        }, COPY_FEEDBACK_RESET_MS);
      })
      .catch((err: unknown) => {
        setCopyStatus('error');
        showNotice('error', getFriendlyPlatformMessage(err, 'copy'));
      });
  };

  const handleDownloadPng = async () => {
    if (!prepared || isDownloading) {
      return;
    }

    setIsDownloading(true);
    setNotice(null);
    try {
      const pngBlob = await exportProcessedPngBlob(prepared, options);
      const filename = buildExportFilename(sourceFilename, options.targetTheme);
      webPlatformAdapter.downloadPng(pngBlob, filename);
    } catch (err: unknown) {
      showNotice('error', getFriendlyPlatformMessage(err, 'download'));
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative flex h-dvh w-full flex-col overflow-hidden bg-[#121214] text-zinc-100"
      style={{
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingRight: 'env(safe-area-inset-right, 0px)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        paddingLeft: 'env(safe-area-inset-left, 0px)',
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileInputChange}
        className="hidden"
        tabIndex={-1}
      />

      {/* Cabecera compacta estilo app nativa iPadOS */}
      <header className="z-20 flex h-14 shrink-0 items-center justify-between border-b border-white/10 bg-[#18181B]/95 px-3.5 sm:px-5">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src={`${import.meta.env.BASE_URL}icon.svg`}
            alt=""
            className="h-7 w-7 shrink-0 rounded-lg"
            draggable={false}
          />
          <span className="text-base font-semibold tracking-tight text-white">
            NoteFlip
          </span>
          {prepared && (
            <span className="hidden sm:inline-flex items-center rounded-md bg-white/[0.06] px-2 py-0.5 text-[11px] tabular-nums text-zinc-400 ring-1 ring-white/8">
              {prepared.exportDimensions.width} × {prepared.exportDimensions.height} px
            </span>
          )}
        </div>

        {prepared && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleOpenFilePicker}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-white/[0.06] px-3 text-xs font-medium text-zinc-200 transition hover:bg-white/[0.11] active:scale-[0.98] cursor-pointer"
            >
              <PhotoUploadIcon className="h-4 w-4 text-zinc-300" />
              <span>Cambiar</span>
            </button>

            <button
              type="button"
              onClick={handleClearImage}
              aria-label="Limpiar imagen actual"
              title="Limpiar imagen actual"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl bg-white/[0.04] px-2.5 text-xs font-medium text-zinc-400 transition hover:bg-red-500/15 hover:text-red-300 active:scale-[0.98] cursor-pointer"
            >
              <TrashClearIcon className="h-4 w-4" />
              <span className="hidden sm:inline">Limpiar</span>
            </button>
          </div>
        )}
      </header>

      {/* Banner flotante de avisos / errores con acción clara */}
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute top-15 right-4 left-4 z-30 flex justify-center"
        >
          <div
            className={`pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl border px-4 py-2.5 text-xs sm:text-sm font-medium shadow-xl backdrop-blur-md ${
              notice.kind === 'error'
                ? 'border-amber-400/35 bg-zinc-900/95 text-amber-200'
                : 'border-sky-400/30 bg-zinc-900/95 text-zinc-100'
            }`}
          >
            <span className="flex-1 leading-snug">{notice.message}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="rounded-lg px-2 py-1 text-xs font-semibold text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}

      {/* Área principal: adaptable a Split View (columna) y horizontal pantalla completa (fila en lg+) */}
      <main className="flex flex-1 min-h-0 min-w-0 flex-col lg:flex-row">
        {!prepared ? (
          <EmptyState
            isLoading={isLoadingImage}
            onPasteFromClipboard={() => void handlePasteButton()}
            onOpenFilePicker={handleOpenFilePicker}
          />
        ) : (
          <>
            <PreviewStage
              prepared={prepared}
              background={background}
              onSelectBackground={setBackground}
              originalCanvasRef={originalCanvasRef}
              processedCanvasRef={processedCanvasRef}
            />
            <ControlsPanel
              options={options}
              copyStatus={copyStatus}
              isDownloading={isDownloading}
              onSelectTheme={handleSelectTheme}
              onSelectPreset={handleSelectPreset}
              onChangeThreshold={handleChangeThreshold}
              onChangeContrast={handleChangeContrast}
              onResetSliders={handleResetSliders}
              onCopyPng={handleCopyPng}
              onDownloadPng={() => void handleDownloadPng()}
            />
          </>
        )}
      </main>

      {/* Overlay global de Drag & Drop activo tanto vacío como con imagen cargada */}
      {isDraggingOver && (
        <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-zinc-950/75 p-6 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-2 rounded-3xl border-2 border-dashed border-sky-400 bg-[#1C1C1E]/95 px-8 py-6 text-center shadow-2xl">
            <PhotoUploadIcon className="h-9 w-9 text-sky-400" />
            <p className="text-base font-semibold text-white">
              Suelta la imagen para cargarla en NoteFlip
            </p>
            <p className="text-xs text-zinc-400">
              Reemplazará el lienzo actual al instante
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
