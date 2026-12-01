// @vitest-environment jsdom
import { act, fireEvent, render, screen, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { NotificationWindow } from './NotificationWindow';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn() }));

type Notice = { title: string; body: string; mode: 'timed' | 'manual'; seconds: number; theme: 'light' | 'dark' | 'system' };
let receive: ((event: { payload: Notice }) => void) | undefined;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.mocked(listen).mockImplementation(async (_name, handler) => {
    receive = handler as (event: { payload: Notice }) => void;
    return () => {};
  });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

it('closes a timed alert after the configured number of seconds', () => {
  render(<NotificationWindow />);
  act(() => receive?.({ payload: { title: 'Done', body: 'Take a break', mode: 'timed', seconds: 3, theme: 'light' } }));
  expect(screen.getByText('Take a break')).toBeTruthy();
  act(() => vi.advanceTimersByTime(2999));
  expect(invoke).not.toHaveBeenCalled();
  act(() => vi.advanceTimersByTime(1));
  expect(invoke).toHaveBeenCalledWith('dismiss_notification');
});

it('keeps a manual alert visible until its close button is pressed', () => {
  render(<NotificationWindow />);
  act(() => receive?.({ payload: { title: 'Done', body: 'Take a break', mode: 'manual', seconds: 10, theme: 'dark' } }));
  act(() => vi.advanceTimersByTime(30000));
  expect(invoke).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Close notification' }));
  expect(invoke).toHaveBeenCalledWith('dismiss_notification');
  expect(invoke).not.toHaveBeenCalledWith('open_from_notification');
});

it('opens the app when the notification is clicked', () => {
  render(<NotificationWindow />);
  fireEvent.click(screen.getByRole('button', { name: 'Open My Neighbor Pomodoro' }));
  expect(invoke).toHaveBeenCalledWith('open_from_notification');
});
