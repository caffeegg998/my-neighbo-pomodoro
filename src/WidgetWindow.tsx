import { useEffect, useState, type MouseEvent } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { LogicalSize, PhysicalPosition } from '@tauri-apps/api/dpi';
import { listen } from '@tauri-apps/api/event';
import { availableMonitors, getCurrentWindow } from '@tauri-apps/api/window';
import { ArrowCounterClockwise, ArrowSquareOut, ArrowsInSimple, ArrowsOutSimple, Clock, DotsSixVertical, Pause, Play, X } from '@phosphor-icons/react';
import { effectiveLanguage, strings } from './i18n';
import { formatTime, remainingFor, type Settings, type TimerSnapshot } from './types';
import { widgetAppearanceStyle, widgetWindowSize } from './widgetAppearance';

type WidgetState = { settings: Settings; timer: TimerSnapshot };
const positionKey = 'pomodoro-vibe:widget-position';

export function WidgetWindow() {
  const [state, setState] = useState<WidgetState | null>(null);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [positionReady, setPositionReady] = useState(false);
  const [dark, setDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  const settings = state?.settings;
  const timer = state?.timer;
  const nativeGlass = /Mac/i.test(navigator.userAgent) && settings?.widgetPreset === 'liquidGlass';
  const lineConfigured = settings?.widgetLayout === 'line';
  const layout = lineConfigured && !expanded ? 'line' : 'block';
  const language = effectiveLanguage(settings?.language ?? '');
  const t = strings(language);
  const total = Math.max(2, settings?.longBreakEvery ?? 4);
  const completed = timer?.phase === 'longBreak' ? total : Math.min(timer?.focusCycle ?? 0, total);
  const active = timer?.phase === 'focus' && (timer.status === 'running' || timer.status === 'paused');
  const remaining = timer ? remainingFor(timer, now) : 0;
  const progress = timer && timer.durationSeconds > 0 ? Math.max(0, Math.min(1, 1 - remaining / timer.durationSeconds)) : 0;

  useEffect(() => {
    document.documentElement.classList.add('widget-window-html');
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
      document.documentElement.classList.remove('widget-window-html');
    };
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const theme = settings?.theme === 'system' || !settings?.theme
        ? (media.matches ? 'dark' : 'light') : settings.theme;
      document.documentElement.dataset.theme = theme;
      setDark(theme === 'dark');
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [settings?.theme]);

  useEffect(() => { setExpanded(false); }, [settings?.widgetLayout]);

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
      finally { if (mounted) setPositionReady(true); }
    })();
    return () => { mounted = false; stopMoved?.(); };
  }, []);

  useEffect(() => {
    if (!settings || !positionReady) return;
    const current = getCurrentWindow();
    const size = widgetWindowSize(layout, settings.widgetSizePercent);
    void (async () => {
      try {
        await current.setSize(new LogicalSize(size.width, size.height));
        const [position, outer, monitors] = await Promise.all([current.outerPosition(), current.outerSize(), availableMonitors()]);
        const monitor = monitors.find(({ workArea }) =>
          position.x + outer.width / 2 >= workArea.position.x && position.x + outer.width / 2 < workArea.position.x + workArea.size.width &&
          position.y + outer.height / 2 >= workArea.position.y && position.y + outer.height / 2 < workArea.position.y + workArea.size.height) ?? monitors[0];
        if (!monitor) return;
        const area = monitor.workArea;
        const x = Math.max(area.position.x, Math.min(position.x, area.position.x + area.size.width - outer.width));
        const y = Math.max(area.position.y, Math.min(position.y, area.position.y + area.size.height - outer.height));
        if (x !== position.x || y !== position.y) await current.setPosition(new PhysicalPosition(x, y));
      } catch (error) { console.warn('Could not resize widget:', error); }
    })();
  }, [layout, positionReady, settings?.widgetSizePercent]);

  const drag = (event: MouseEvent<HTMLElement>) => {
    if (event.button !== 0 || (event.target as Element).closest('button')) return;
    void getCurrentWindow().startDragging();
  };

  const dragHandle = (event: MouseEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    void getCurrentWindow().startDragging();
  };

  const runTimerAction = async (command: string, args?: Record<string, unknown>) => {
    setBusy(true);
    setActionError(false);
    try {
      const snapshot = await invoke<TimerSnapshot>(command, args);
      setState((current) => current ? { ...current, timer: snapshot } : current);
    } catch (error) {
      console.warn('Could not control widget timer:', error);
      setActionError(true);
    } finally {
      setBusy(false);
    }
  };

  const toggleTimer = () => {
    if (!timer || busy) return;
    if (timer.status === 'running') void runTimerAction('pause_timer');
    else if (timer.status === 'paused') void runTimerAction('resume_timer');
    else void runTimerAction('start_timer', {
      kind: timer.phase,
      taskId: timer.phase === 'focus' ? localStorage.getItem('pomodoro-vibe:selected-task') || timer.taskId : null,
    });
  };

  const playLabel = timer?.status === 'running' ? t.pause : timer?.status === 'paused' ? t.resume : timer?.phase === 'focus' ? t.startFocus : t.startBreak;

  const dots = <span className="widget-dots" aria-label={`${completed}/${total} ${t.cycles}`}>
    {Array.from({ length: total }, (_, index) => <span key={index} className={`widget-dot${index < completed ? ' completed' : ''}${active && index === completed ? ' active' : ''}`} />)}
  </span>;

  const actions = <span className="widget-actions">
    <button className="widget-timer-action widget-play" type="button" title={playLabel} aria-label={playLabel} disabled={!timer || busy} onClick={toggleTimer}>{timer?.status === 'running' ? <Pause size={15} weight="fill" /> : <Play size={15} weight="fill" />}</button>
    <button className="widget-timer-action" type="button" title={t.reset} aria-label={t.reset} disabled={!timer || busy} onClick={() => { if (timer) void runTimerAction('reset_timer', { kind: timer.phase }); }}><ArrowCounterClockwise size={15} /></button>
    {lineConfigured && <button type="button" title={layout === 'line' ? t.widgetExpand : t.widgetCollapse} aria-label={layout === 'line' ? t.widgetExpand : t.widgetCollapse} onClick={() => setExpanded((old) => !old)}>{layout === 'line' ? <ArrowsOutSimple size={15} /> : <ArrowsInSimple size={15} />}</button>}
    <button type="button" title={t.openApp} aria-label={t.openApp} onClick={() => { setExpanded(false); void invoke('show_main_window'); }}><ArrowSquareOut size={15} /></button>
    <button type="button" title={t.hideWidget} aria-label={t.hideWidget} onClick={() => { setExpanded(false); void invoke('hide_widget'); }}><X size={15} /></button>
  </span>;

  return <section className={`widget-card widget-layout-${layout} widget-preset-${settings?.widgetPreset ?? 'solid'}${nativeGlass ? ' widget-native-glass' : ''}`} style={settings ? widgetAppearanceStyle(settings, dark, nativeGlass) : undefined} aria-label={t.minimizeToWidget} title={actionError ? t.error : undefined} onMouseDown={layout === 'block' ? drag : undefined} onClick={layout === 'line' ? (event) => { if (!(event.target as Element).closest('button')) setExpanded(true); } : undefined}>
    {layout === 'line' ? <div className="widget-line-row">
      <button className="widget-grip" type="button" title={t.widgetDrag} aria-label={t.widgetDrag} onMouseDown={dragHandle}><DotsSixVertical size={18} /></button>
      <strong className="widget-time">{timer ? formatTime(remaining) : '--:--'}</strong>
      {dots}
      {actions}
    </div> : <>
      <div className="widget-header">
        <span className="widget-phase"><Clock size={15} weight="duotone" />{timer ? t[timer.phase] : t.focus}</span>
        {actions}
      </div>
      <div className="widget-time-row"><strong className="widget-time">{timer ? formatTime(remaining) : '--:--'}</strong><span className="widget-status" role="status" title={actionError ? t.error : undefined}>{actionError ? t.error : timer?.status === 'running' ? t.running : timer?.status === 'paused' ? t.paused : timer?.status === 'finished' ? t.finished : t.ready}</span></div>
      <div className="widget-progress" aria-hidden="true"><span style={{ width: `${progress * 100}%` }} /></div>
      <div className="widget-footer">{dots}<span className="widget-cycle">{completed}/{total}</span></div>
    </>}
  </section>;
}
