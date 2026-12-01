import type { CSSProperties } from 'react';
import { ArrowCounterClockwise, ArrowSquareOut, ArrowsOutSimple, Clock, DotsSixVertical, Play, X } from '@phosphor-icons/react';
import { strings } from './i18n';
import type { Language, Settings } from './types';
import { widgetAppearanceStyle, widgetWindowSize } from './widgetAppearance';

export function WidgetPreview({ settings, language, dark }: { settings: Settings; language: Language; dark: boolean }) {
  const t = strings(language);
  const scale = settings.widgetSizePercent / 100;
  const size = widgetWindowSize(settings.widgetLayout, settings.widgetSizePercent);
  const style = {
    ...widgetAppearanceStyle(settings, dark),
    '--widget-preview-width': `${size.width - 12 * scale}px`,
    '--widget-preview-height': `${size.height - 12 * scale}px`,
  } as CSSProperties;
  const dots = <span className="widget-dots" aria-hidden="true">
    {Array.from({ length: settings.longBreakEvery }, (_, index) => <span className={`widget-dot${index < 2 ? ' completed' : index === 2 ? ' active' : ''}`} key={index} />)}
  </span>;
  const actions = <span className="widget-actions">
    <button className="widget-timer-action widget-play" type="button"><Play size={15} weight="fill" /></button>
    <button className="widget-timer-action" type="button"><ArrowCounterClockwise size={15} /></button>
    {settings.widgetLayout === 'line' && <button type="button"><ArrowsOutSimple size={15} /></button>}
    <button type="button"><ArrowSquareOut size={15} /></button>
    <button type="button"><X size={15} /></button>
  </span>;

  const surfaceStyle = dark
    ? { '--panel': '#262d29', '--panel-soft': '#222925', '--text': '#eff0e9', '--muted': '#89958c', '--line': '#38423b', '--accent': '#ee8d76', '--green': '#a8bea1' }
    : { '--panel': '#fffefa', '--panel-soft': '#faf9f5', '--text': '#28302c', '--muted': '#89918b', '--line': '#e5e6df', '--accent': '#d76b57', '--green': '#738b70' };
  return <div className={`widget-preview-surface${dark ? ' widget-preview-dark' : ''}`} style={surfaceStyle as CSSProperties} aria-label={t.widgetPreview} role="img">
    <div className={`widget-card widget-layout-${settings.widgetLayout} widget-preset-${settings.widgetPreset}`} style={style} aria-hidden="true">
      {settings.widgetLayout === 'line' ? <div className="widget-line-row">
        <button className="widget-grip" type="button"><DotsSixVertical size={18} /></button>
        <strong className="widget-time">25:00</strong>{dots}{actions}
      </div> : <>
        <div className="widget-header"><span className="widget-phase"><Clock size={15} weight="duotone" />{t.focus}</span>{actions}</div>
        <div className="widget-time-row"><strong className="widget-time">25:00</strong><span className="widget-status">{t.ready}</span></div>
        <div className="widget-progress" aria-hidden="true"><span style={{ width: '36%' }} /></div>
        <div className="widget-footer">{dots}<span className="widget-cycle">2/{settings.longBreakEvery}</span></div>
      </>}
    </div>
  </div>;
}
