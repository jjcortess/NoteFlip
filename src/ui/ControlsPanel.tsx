import {
  PRESET_DEFAULTS,
  type PresetMode,
  type ProcessOptions,
  type TargetTheme,
} from '../core';
import { formatPercent } from './helpers';
import {
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  MoonSheetIcon,
  SunSheetIcon,
} from './icons';
import type { CopyStatus } from './types';

interface ControlsPanelProps {
  readonly options: ProcessOptions;
  readonly copyStatus: CopyStatus;
  readonly isDownloading: boolean;
  readonly onSelectTheme: (theme: TargetTheme) => void;
  readonly onSelectPreset: (preset: PresetMode) => void;
  readonly onChangeThreshold: (threshold: number) => void;
  readonly onChangeContrast: (contrast: number) => void;
  readonly onResetSliders: () => void;
  readonly onCopyPng: () => void;
  readonly onDownloadPng: () => void;
}

const PRESET_ITEMS: readonly { id: PresetMode; label: string }[] = [
  { id: 'digital', label: 'PDF / Digital' },
  { id: 'photo', label: 'Foto / Sombras' },
  { id: 'monochrome', label: 'Tinta Pura' },
];

export function ControlsPanel({
  options,
  copyStatus,
  isDownloading,
  onSelectTheme,
  onSelectPreset,
  onChangeThreshold,
  onChangeContrast,
  onResetSliders,
  onCopyPng,
  onDownloadPng,
}: ControlsPanelProps) {
  const defaults = PRESET_DEFAULTS[options.preset];
  const isCustomSliders =
    Math.abs(options.threshold - defaults.threshold) > 0.005 ||
    Math.abs(options.contrast - defaults.contrast) > 0.005;

  const copyButtonClass =
    copyStatus === 'copied'
      ? 'bg-emerald-500 text-zinc-950 shadow-emerald-500/25 hover:bg-emerald-400'
      : copyStatus === 'error'
        ? 'bg-amber-400 text-zinc-950 shadow-amber-400/20 hover:bg-amber-300'
        : 'bg-sky-500 text-zinc-950 shadow-sky-500/25 hover:bg-sky-400';

  const copyButtonLabel =
    copyStatus === 'copying'
      ? 'Copiando…'
      : copyStatus === 'copied'
        ? '¡Copiado!'
        : copyStatus === 'error'
          ? 'Reintentar copia'
          : 'Copiar PNG';

  return (
    <aside
      aria-label="Controles de adaptación y exportación"
      className="flex max-h-[48dvh] w-full shrink-0 flex-col border-t border-white/10 bg-[#1C1C1E] lg:h-full lg:max-h-none lg:w-[356px] xl:w-[380px] lg:border-t-0 lg:border-l"
    >
      {/* Cuerpo de controles desplazable en pantallas bajas o Split View estrecho */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pt-3 pb-3 lg:px-5 lg:py-5">
        <div className="flex flex-col gap-3.5 lg:gap-5">
          {/* Selector de destino: Hoja Oscura / Hoja Clara */}
          <div>
            <span className="mb-1.5 hidden lg:block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Destino del apunte
            </span>
            <div
              role="radiogroup"
              aria-label="Tema de hoja destino"
              className="grid grid-cols-2 gap-1 rounded-2xl bg-zinc-950/60 p-1 ring-1 ring-white/8"
            >
              <button
                type="button"
                role="radio"
                aria-checked={options.targetTheme === 'dark'}
                onClick={() => onSelectTheme('dark')}
                className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold transition cursor-pointer ${
                  options.targetTheme === 'dark'
                    ? 'bg-[#2C2C30] text-white shadow-sm ring-1 ring-white/15'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <MoonSheetIcon className="h-4 w-4 text-sky-400" />
                <span>Hoja Oscura</span>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={options.targetTheme === 'light'}
                onClick={() => onSelectTheme('light')}
                className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold transition cursor-pointer ${
                  options.targetTheme === 'light'
                    ? 'bg-zinc-100 text-zinc-950 shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <SunSheetIcon className="h-4 w-4 text-amber-500" />
                <span>Hoja Clara</span>
              </button>
            </div>
          </div>

          {/* 3 píldoras de preset */}
          <div>
            <span className="mb-1.5 hidden lg:block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Tipo de captura
            </span>
            <div
              role="radiogroup"
              aria-label="Modo de procesado"
              className="grid grid-cols-3 gap-1.5"
            >
              {PRESET_ITEMS.map((item) => {
                const active = options.preset === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onSelectPreset(item.id)}
                    className={`inline-flex min-h-[44px] items-center justify-center rounded-xl px-2 text-center text-xs sm:text-[13px] font-semibold leading-tight transition cursor-pointer ${
                      active
                        ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/50'
                        : 'bg-white/[0.04] text-zinc-300 ring-1 ring-white/8 hover:bg-white/[0.08]'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2 sliders táctiles compactos */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="hidden lg:inline text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Ajuste fino
              </span>
              {isCustomSliders && (
                <button
                  type="button"
                  onClick={onResetSliders}
                  className="ml-auto rounded-lg px-2 py-1 text-xs font-medium text-sky-400 hover:bg-sky-400/10 cursor-pointer"
                >
                  Restablecer
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-x-4 gap-y-1.5 rounded-2xl bg-zinc-950/45 px-3.5 py-2.5 ring-1 ring-white/8">
              <div>
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="slider-threshold" className="font-medium text-zinc-300">
                    Umbral de fondo
                  </label>
                  <span className="tabular-nums font-semibold text-zinc-200">
                    {formatPercent(options.threshold)}
                  </span>
                </div>
                <input
                  id="slider-threshold"
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={options.threshold}
                  onChange={(e) => onChangeThreshold(Number(e.currentTarget.value))}
                  className="noteflip-slider"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="slider-contrast" className="font-medium text-zinc-300">
                    Contraste de trazo
                  </label>
                  <span className="tabular-nums font-semibold text-zinc-200">
                    {formatPercent(options.contrast)}
                  </span>
                </div>
                <input
                  id="slider-contrast"
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={options.contrast}
                  onChange={(e) => onChangeContrast(Number(e.currentTarget.value))}
                  className="noteflip-slider"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Barra fija inferior de salida: Copiar PNG + Descargar siempre accesibles */}
      <div className="shrink-0 border-t border-white/10 bg-[#1C1C1E] px-4 py-3 lg:px-5 lg:py-4">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onCopyPng}
            disabled={copyStatus === 'copying'}
            className={`inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl px-4 text-base font-semibold shadow-lg transition active:scale-[0.98] disabled:opacity-60 cursor-pointer ${copyButtonClass}`}
          >
            {copyStatus === 'copied' ? (
              <CheckIcon className="h-5 w-5" />
            ) : (
              <CopyIcon className="h-5 w-5" />
            )}
            <span>{copyButtonLabel}</span>
          </button>

          <button
            type="button"
            onClick={onDownloadPng}
            disabled={isDownloading}
            aria-label="Descargar PNG"
            title="Descargar PNG"
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-white/14 bg-white/[0.06] px-4 text-sm font-semibold text-zinc-100 transition active:scale-[0.98] hover:bg-white/[0.11] disabled:opacity-50 cursor-pointer"
          >
            <DownloadIcon className="h-5 w-5 text-zinc-200" />
            <span>{isDownloading ? 'Guardando…' : 'Descargar'}</span>
          </button>
        </div>
      </div>
    </aside>
  );
}
