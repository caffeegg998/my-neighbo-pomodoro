import type { CSSProperties } from 'react';
import type { Settings, WidgetLayout } from './types';

export function widgetWindowSize(layout: WidgetLayout, sizePercent: number) {
  const scale = sizePercent / 100;
  const base = layout === 'line' ? { width: 440, height: 72 } : { width: 286, height: 156 };
  return { width: Math.round(base.width * scale), height: Math.round(base.height * scale) };
}

function glassFill(hex: string, dark: boolean, nativeGlass: boolean): string {
  const red = Number.parseInt(hex.slice(1, 3), 16);
  const green = Number.parseInt(hex.slice(3, 5), 16);
  const blue = Number.parseInt(hex.slice(5, 7), 16);
  return `rgba(${red}, ${green}, ${blue}, ${nativeGlass ? 0.08 : dark ? 0.42 : 0.34})`;
}

export function widgetAppearanceStyle(settings: Settings, dark = false, nativeGlass = false): CSSProperties {
  const style: Record<string, string> = { '--widget-scale': String(settings.widgetSizePercent / 100) };
  if (settings.widgetBackgroundColor) style['--widget-background'] = settings.widgetBackgroundColor;
  if (settings.widgetPreset === 'liquidGlass') {
    style['--widget-glass-fill'] = glassFill(settings.widgetBackgroundColor || (dark ? '#262d29' : '#fffefa'), dark, nativeGlass);
  }
  if (settings.widgetClockColor) style['--widget-clock'] = settings.widgetClockColor;
  if (settings.widgetButtonColor) style['--widget-button'] = settings.widgetButtonColor;
  if (settings.widgetDotColor) style['--widget-dot'] = settings.widgetDotColor;
  return style as CSSProperties;
}
