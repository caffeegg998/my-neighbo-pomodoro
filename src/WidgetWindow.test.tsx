// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { availableMonitors, getCurrentWindow } from '@tauri-apps/api/window';
import { WidgetWindow } from './WidgetWindow';
import { defaultSettings, type Settings, type TimerSnapshot } from './types';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn().mockResolvedValue(() => {}) }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: vi.fn(), availableMonitors: vi.fn() }));

let moved: ((event: { payload: { x: number; y: number } }) => void) | undefined;
const startDragging = vi.fn().mockResolvedValue(undefined);
let currentSize = { width: 286, height: 156 };
const setSize = vi.fn(async (size: { width: number; height: number }) => { currentSize = size; });
const setPosition = vi.fn().mockResolvedValue(undefined);
let timerState: TimerSnapshot;
let widgetSettings: Settings;
let restoreUserAgent: (() => void) | undefined;

beforeEach(() => {
  vi.clearAllMocks();
  moved = undefined;
  currentSize = { width: 286, height: 156 };
  widgetSettings = { ...defaultSettings };
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    clear: () => values.clear(),
  });
  vi.mocked(getCurrentWindow).mockReturnValue({
    startDragging,
    setSize,
    setPosition,
    outerPosition: async () => ({ x: 100, y: 100 }),
    outerSize: async () => currentSize,
    onMoved: async (handler: typeof moved) => { moved = handler; return () => {}; },
  } as unknown as ReturnType<typeof getCurrentWindow>);
  vi.mocked(availableMonitors).mockResolvedValue([{ workArea: { position: { x: 0, y: 0 }, size: { width: 1920, height: 1080 } } }] as unknown as Awaited<ReturnType<typeof availableMonitors>>);
  timerState = { phase: 'focus', status: 'paused', remainingSeconds: 900, durationSeconds: 1500, deadlineMs: null, taskId: null, focusCycle: 2 };
  vi.mocked(invoke).mockImplementation(async (command) => {
    if (command === 'widget_state') return { settings: widgetSettings, timer: timerState };
    if (command === 'resume_timer' || command === 'start_timer') timerState = { ...timerState, status: 'running', deadlineMs: Date.now() + timerState.remainingSeconds * 1000 };
    if (command === 'pause_timer') timerState = { ...timerState, status: 'paused', deadlineMs: null };
    if (command === 'reset_timer') timerState = { ...timerState, status: 'idle', remainingSeconds: 1500, deadlineMs: null, taskId: null };
    return timerState;
  });
});

afterEach(() => { cleanup(); restoreUserAgent?.(); restoreUserAgent = undefined; vi.unstubAllGlobals(); });

it('shows the clock and session dots, and opens or hides the widget', async () => {
  render(<WidgetWindow />);
  expect(await screen.findByText('15:00')).toBeTruthy();
  expect(document.querySelectorAll('.widget-dot.completed')).toHaveLength(2);
  expect(document.querySelectorAll('.widget-dot.active')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Open app' }));
  fireEvent.click(screen.getByRole('button', { name: 'Hide widget' }));
  expect(invoke).toHaveBeenCalledWith('show_main_window');
  expect(invoke).toHaveBeenCalledWith('hide_widget');
});

it('drags from the widget body and remembers its new position', async () => {
  render(<WidgetWindow />);
  await screen.findByText('15:00');
  await waitFor(() => expect(moved).toBeDefined());
  fireEvent.mouseDown(screen.getByRole('region', { name: 'Floating widget' }), { button: 0 });
  expect(startDragging).toHaveBeenCalledOnce();
  fireEvent.mouseDown(screen.getByRole('button', { name: 'Open app' }), { button: 0 });
  expect(startDragging).toHaveBeenCalledOnce();
  act(() => moved?.({ payload: { x: 120, y: 80 } }));
  expect(localStorage.getItem('pomodoro-vibe:widget-position')).toBe('{"x":120,"y":80}');
});

it('resumes, pauses, and resets the active timer from the widget', async () => {
  render(<WidgetWindow />);
  await screen.findByText('15:00');
  fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy());
  expect(invoke).toHaveBeenCalledWith('resume_timer', undefined);
  fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Resume' })).toBeTruthy());
  expect(invoke).toHaveBeenCalledWith('pause_timer', undefined);
  fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
  await screen.findByText('25:00');
  expect(invoke).toHaveBeenCalledWith('reset_timer', { kind: 'focus' });
});

it('starts an idle focus session from the widget', async () => {
  timerState = { ...timerState, status: 'idle', remainingSeconds: 1500 };
  localStorage.setItem('pomodoro-vibe:selected-task', 'task-1');
  render(<WidgetWindow />);
  await screen.findByText('25:00');
  fireEvent.click(screen.getByRole('button', { name: 'Start focus' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy());
  expect(invoke).toHaveBeenCalledWith('start_timer', { kind: 'focus', taskId: 'task-1' });
});

it('expands the one-line widget, collapses it, and drags from its handle', async () => {
  widgetSettings = { ...widgetSettings, widgetLayout: 'line' };
  render(<WidgetWindow />);
  await screen.findByText('15:00');
  await waitFor(() => expect(setSize).toHaveBeenCalledWith(expect.objectContaining({ width: 440, height: 72 })));
  expect(screen.getByRole('region', { name: 'Floating widget' }).classList.contains('widget-layout-line')).toBe(true);
  fireEvent.mouseDown(screen.getByRole('button', { name: 'Drag widget' }), { button: 0 });
  expect(startDragging).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByText('15:00'));
  await waitFor(() => expect(screen.getByRole('region', { name: 'Floating widget' }).classList.contains('widget-layout-block')).toBe(true));
  expect(setSize).toHaveBeenCalledWith(expect.objectContaining({ width: 286, height: 156 }));
  fireEvent.click(screen.getByRole('button', { name: 'Collapse widget' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Expand widget' })).toBeTruthy());
});

it('applies Liquid Glass, custom colors, and the configured size', async () => {
  timerState = { ...timerState, status: 'running', deadlineMs: Date.now() + 900_000 };
  widgetSettings = { ...widgetSettings, theme: 'dark', widgetLayout: 'line', widgetPreset: 'liquidGlass', widgetSizePercent: 130,
    widgetBackgroundColor: '#123456', widgetClockColor: '#abcdef', widgetButtonColor: '#ff9900', widgetDotColor: '#33cc88' };
  render(<WidgetWindow />);
  await screen.findByText('15:00');
  const card = screen.getByRole('region', { name: 'Floating widget' });
  expect(card.classList.contains('widget-preset-liquidGlass')).toBe(true);
  expect(card.style.getPropertyValue('--widget-background')).toBe('#123456');
  await waitFor(() => expect(card.style.getPropertyValue('--widget-glass-fill')).toBe('rgba(18, 52, 86, 0.42)'));
  expect(card.style.getPropertyValue('--widget-clock')).toBe('#abcdef');
  expect(card.style.getPropertyValue('--widget-button')).toBe('#ff9900');
  expect(card.style.getPropertyValue('--widget-dot')).toBe('#33cc88');
  await waitFor(() => expect(setSize).toHaveBeenCalledWith(expect.objectContaining({ width: 572, height: 94 })));
});

it('keeps the running macOS widget clear for the native glass effect', async () => {
  const userAgentSpy = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Macintosh');
  restoreUserAgent = () => userAgentSpy.mockRestore();
  timerState = { ...timerState, status: 'running', deadlineMs: Date.now() + 900_000 };
  widgetSettings = { ...widgetSettings, widgetPreset: 'liquidGlass' };
  render(<WidgetWindow />);
  await screen.findByText('15:00');
  const card = screen.getByRole('region', { name: 'Floating widget' });
  expect(card.classList.contains('widget-native-glass')).toBe(true);
  expect(card.style.getPropertyValue('--widget-glass-fill')).toBe('rgba(255, 254, 250, 0.08)');
});
