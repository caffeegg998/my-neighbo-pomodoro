import { useEffect, useState, type MouseEvent } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { PhysicalPosition } from '@tauri-apps/api/dpi';
import { listen } from '@tauri-apps/api/event';
import { availableMonitors, getCurrentWindow } from '@tauri-apps/api/window';
import { ArrowSquareOut, Clock, X } from '@phosphor-icons/react';
import { effectiveLanguage, strings } from './i18n';
import { formatTime, remainingFor, type Settings, type TimerSnapshot } from './types';

type WidgetState = { settings: Settings; timer: TimerSnapshot };
const positionKey = 'pomodoro-vibe:widget-position';

export function WidgetWindow() {
  const [state, setState] = useState<WidgetState | null>(null);
  const [now, setNow] = useState(Date.now());
  const settings = state?.settings;
  const timer = state?.timer;
  const language = effectiveLanguage(settings?.language ?? '');
  const t = strings(language);
  const total = Math.max(2, settings?.longBreakEvery ?? 4);
  const completed = timer?.phase === 'longBreak' ? total : Math.min(timer?.focusCycle ?? 0, total);
  const active = timer?.phase === 'focus' && (timer.status === 'running' || timer.status === 'paused');
  const remaining = timer ? remainingFor(timer, now) : 0;
  const progress = timer && timer.durationSeconds > 0 ? Math.max(0, Math.min(1, 1 - remaining / timer.durationSeconds)) : 0;

  useEffect(() => {
    document.body.classList.add('widget-window-body');
    let mounted = true;
    const unlisten: Array<() => void> = [];
    void Promise.all([
      listen<TimerSnapshot>('timer-state', (event) => {
        if (mounted) setState((current) => current ? { ...current, timer: event.payload } : current);
      }),
      listen<Settings>('settings-state', (event) => {
        if (mounted) setState((current) => current ? { ...current, settings: event.payload } : current);
      }),
    ]).then((off) => { if (mounted) unlisten.push(...off); else off.forEach((stop) => stop()); })
      .catch((error) => console.warn('Could not subscribe to widget updates:', error));
    void invoke<WidgetState>('widget_state').then((snapshot) => { if (mounted) setState(snapshot); })
      .catch((error) => console.warn('Could not load widget state:', error));
    const interval = window.setInterval(() => setNow(Date.now()), 500);
    return () => {
      mounted = false;
      unlisten.forEach((stop) => stop());
      window.clearInterval(interval);
      document.body.classList.remove('widget-window-body');
    };
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      document.documentElement.dataset.theme = settings?.theme === 'system' || !settings?.theme
        ? (media.matches ? 'dark' : 'light') : settings.theme;
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [settings?.theme]);

  useEffect(() => {
    let mounted = true;
    const current = getCurrentWindow();
    let stopMoved: (() => void) | undefined;
    void (async () => {
      try {
        const stored = localStorage.getItem(positionKey);
        if (stored) {
          const { x, y } = JSON.parse(stored) as { x: number; y: number };
          if (Number.isFinite(x) && Number.isFinite(y)) {
            const [monitors, size] = await Promise.all([availableMonitors(), current.outerSize()]);
            const visible = monitors.some(({ workArea }) =>
              x + size.width - 40 > workArea.position.x && x + 40 < workArea.position.x + workArea.size.width &&
              y + size.height - 40 > workArea.position.y && y + 40 < workArea.position.y + workArea.size.height);
            if (visible) await current.setPosition(new PhysicalPosition(x, y));
          }
        }
        const off = await current.onMoved(({ payload }) => {
          localStorage.setItem(positionKey, JSON.stringify({ x: payload.x, y: payload.y }));
        });
        if (mounted) stopMoved = off; else off();
      } catch (error) { console.warn('Could not restore widget position:', error); }
    })();
    return () => { mounted = false; stopMoved?.(); };
  }, []);

  const drag = (event: MouseEvent<HTMLElement>) => {
    if (event.button !== 0 || (event.target as Element).closest('button')) return;
    void getCurrentWindow().startDragging();
  };

  return <section className="widget-card" aria-label={t.minimizeToWidget} onMouseDown={drag}>
    <div className="widget-header">
      <span className="widget-phase"><Clock size={15} weight="duotone" />{timer ? t[timer.phase] : t.focus}</span>
      <span className="widget-actions">
        <button type="button" title={t.openApp} aria-label={t.openApp} onClick={() => void invoke('show_main_window')}><ArrowSquareOut size={15} /></button>
        <button type="button" title={t.hideWidget} aria-label={t.hideWidget} onClick={() => void invoke('hide_widget')}><X size={15} /></button>
      </span>
    </div>
    <div className="widget-time-row"><strong className="widget-time">{timer ? formatTime(remaining) : '--:--'}</strong><span className="widget-status">{timer?.status === 'running' ? t.running : timer?.status === 'paused' ? t.paused : timer?.status === 'finished' ? t.finished : t.ready}</span></div>
    <div className="widget-progress" aria-hidden="true"><span style={{ width: `${progress * 100}%` }} /></div>
    <div className="widget-footer"><span className="widget-dots" aria-label={`${completed}/${total} ${t.cycles}`}>
      {Array.from({ length: total }, (_, index) => <span key={index} className={`widget-dot${index < completed ? ' completed' : ''}${active && index === completed ? ' active' : ''}`} />)}
    </span><span className="widget-cycle">{completed}/{total}</span></div>
  </section>;
}
