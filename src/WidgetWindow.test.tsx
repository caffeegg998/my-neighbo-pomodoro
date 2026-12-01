// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { WidgetWindow } from './WidgetWindow';
import { defaultSettings } from './types';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn().mockResolvedValue(() => {}) }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: vi.fn(), availableMonitors: vi.fn() }));

let moved: ((event: { payload: { x: number; y: number } }) => void) | undefined;
const startDragging = vi.fn().mockResolvedValue(undefined);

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
  vi.mocked(invoke).mockImplementation(async (command) => command === 'widget_state' ? {
    settings: defaultSettings,
    timer: { phase: 'focus', status: 'paused', remainingSeconds: 900, durationSeconds: 1500, deadlineMs: null, taskId: null, focusCycle: 2 },
  } : undefined);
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
