// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { WidgetWindow } from './WidgetWindow';
import { defaultSettings, type TimerSnapshot } from './types';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn().mockResolvedValue(() => {}) }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: vi.fn(), availableMonitors: vi.fn() }));

let moved: ((event: { payload: { x: number; y: number } }) => void) | undefined;
const startDragging = vi.fn().mockResolvedValue(undefined);
let timerState: TimerSnapshot;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    clear: () => values.clear(),
  });
  vi.mocked(getCurrentWindow).mockReturnValue({
    startDragging,
    onMoved: async (handler: typeof moved) => { moved = handler; return () => {}; },
  } as unknown as ReturnType<typeof getCurrentWindow>);
  timerState = { phase: 'focus', status: 'paused', remainingSeconds: 900, durationSeconds: 1500, deadlineMs: null, taskId: null, focusCycle: 2 };
  vi.mocked(invoke).mockImplementation(async (command) => {
    if (command === 'widget_state') return { settings: defaultSettings, timer: timerState };
    if (command === 'resume_timer' || command === 'start_timer') timerState = { ...timerState, status: 'running', deadlineMs: Date.now() + timerState.remainingSeconds * 1000 };
    if (command === 'pause_timer') timerState = { ...timerState, status: 'paused', deadlineMs: null };
    if (command === 'reset_timer') timerState = { ...timerState, status: 'idle', remainingSeconds: 1500, deadlineMs: null, taskId: null };
    return timerState;
  });
});

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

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
