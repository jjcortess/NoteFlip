export type PresetMode = 'digital' | 'photo' | 'monochrome';

export type TargetTheme = 'dark' | 'light';

export interface ProcessOptions {
  readonly preset: PresetMode;
  readonly targetTheme: TargetTheme;
  /** Umbral de limpieza de fondo normalizado en [0, 1]. */
  readonly threshold: number;
  /** Contraste y densidad de trazo normalizado en [0, 1]. */
  readonly contrast: number;
}

export interface PresetTuning {
  readonly threshold: number;
  readonly contrast: number;
}

export const PRESET_DEFAULTS: Readonly<Record<PresetMode, PresetTuning>> = {
  digital: {
    threshold: 0.35,
    contrast: 0.5,
  },
  photo: {
    threshold: 0.55,
    contrast: 0.6,
  },
  monochrome: {
    threshold: 0.55,
    contrast: 0.65,
  },
};

export const DEFAULT_PROCESS_OPTIONS: Readonly<ProcessOptions> = {
  preset: 'digital',
  targetTheme: 'dark',
  threshold: PRESET_DEFAULTS.digital.threshold,
  contrast: PRESET_DEFAULTS.digital.contrast,
};
