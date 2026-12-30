import { describe, expect, it } from 'vitest';
import { PlatformError } from '../platform';
import {
  buildExportFilename,
  formatPercent,
  getFriendlyPlatformMessage,
  syncBackgroundWithTheme,
} from './helpers';

describe('UI pure helpers', () => {
  it('syncBackgroundWithTheme switches between dark-dotted and light-plain while preserving checkerboard', () => {
    expect(syncBackgroundWithTheme('dark-dotted', 'light')).toBe('light-plain');
    expect(syncBackgroundWithTheme('dark-grid', 'light')).toBe('light-plain');
    expect(syncBackgroundWithTheme('light-plain', 'dark')).toBe('dark-dotted');
    expect(syncBackgroundWithTheme('checkerboard', 'light')).toBe('checkerboard');
    expect(syncBackgroundWithTheme('checkerboard', 'dark')).toBe('checkerboard');
  });

  it('buildExportFilename produces clean theme-aware PNG filenames', () => {
    expect(buildExportFilename(null, 'dark')).toBe('noteflip-oscuro.png');
    expect(buildExportFilename(undefined, 'light')).toBe('noteflip-claro.png');
    expect(buildExportFilename('   ', 'dark')).toBe('noteflip-oscuro.png');
    expect(buildExportFilename('Figura 3.2 Termodinamica.JPG', 'dark')).toBe(
      'Figura-3-2-Termodinamica-oscuro.png',
    );
    expect(buildExportFilename('pizarra_clase.heic', 'light')).toBe(
      'pizarra_clase-claro.png',
    );
  });

  it('getFriendlyPlatformMessage maps PlatformError codes to actionable Spanish guidance', () => {
    const denied = new PlatformError('CLIPBOARD_PERMISSION_DENIED', 'Denied');
    expect(getFriendlyPlatformMessage(denied, 'copy')).toContain('Descargar');
    expect(getFriendlyPlatformMessage(denied, 'paste')).toContain('Cmd/Ctrl+V');

    const unsupported = new PlatformError('CLIPBOARD_UNSUPPORTED', 'Unsupported');
    expect(getFriendlyPlatformMessage(unsupported, 'copy')).toContain('Descargar');
  });

  it('formatPercent clamps and formats 0..1 ratios cleanly', () => {
    expect(formatPercent(0)).toBe('0%');
    expect(formatPercent(0.35)).toBe('35%');
    expect(formatPercent(0.556)).toBe('56%');
    expect(formatPercent(1)).toBe('100%');
    expect(formatPercent(1.4)).toBe('100%');
    expect(formatPercent(-0.2)).toBe('0%');
  });
});
