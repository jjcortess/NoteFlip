import { ClipboardPasteIcon, PhotoUploadIcon } from './icons';

interface EmptyStateProps {
  readonly isLoading: boolean;
  readonly onPasteFromClipboard: () => void;
  readonly onOpenFilePicker: () => void;
}

export function EmptyState({
  isLoading,
  onPasteFromClipboard,
  onOpenFilePicker,
}: EmptyStateProps) {
  return (
    <div className="flex flex-1 min-h-0 w-full items-center justify-center p-4 sm:p-8">
      <div className="flex w-full max-w-lg flex-col items-center rounded-3xl border border-white/10 bg-[#1C1C1E]/90 px-6 py-8 sm:px-10 sm:py-11 text-center shadow-2xl">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-400 ring-1 ring-sky-400/25">
          <ClipboardPasteIcon className="h-7 w-7" />
        </div>

        <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-zinc-100">
          Pega o suelta tu captura
        </h2>
        <p className="mt-2 max-w-sm text-sm leading-relaxed text-zinc-400">
          Convierte gráficas de PDF, diagramas o fotos de papel y pizarra en PNGs
          transparentes listos para Goodnotes, Notability o Apple Notes.
        </p>

        <div className="mt-6 flex w-full flex-col sm:flex-row items-stretch justify-center gap-3">
          <button
            type="button"
            onClick={onPasteFromClipboard}
            disabled={isLoading}
            className="inline-flex min-h-[50px] flex-1 items-center justify-center gap-2.5 rounded-2xl bg-sky-500 px-5 py-3 text-base font-semibold text-zinc-950 shadow-lg shadow-sky-500/20 transition active:scale-[0.98] hover:bg-sky-400 disabled:opacity-50 cursor-pointer"
          >
            <ClipboardPasteIcon className="h-5 w-5" />
            <span>{isLoading ? 'Abriendo…' : 'Pegar imagen'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenFilePicker}
            disabled={isLoading}
            className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-2xl border border-white/12 bg-white/[0.06] px-5 py-3 text-sm font-medium text-zinc-100 transition active:scale-[0.98] hover:bg-white/[0.1] disabled:opacity-50 cursor-pointer"
          >
            <PhotoUploadIcon className="h-5 w-5 text-zinc-300" />
            <span>Elegir foto o archivo</span>
          </button>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-zinc-500">
          <span>Atajo rápido: Cmd/Ctrl + V</span>
          <span aria-hidden="true">·</span>
          <span>Arrastrar y soltar en Split View</span>
          <span aria-hidden="true">·</span>
          <span>100 % local y offline</span>
        </div>
      </div>
    </div>
  );
}
