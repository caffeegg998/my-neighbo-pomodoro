// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import App from './App';
import { api } from './api';

vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({ setTheme: async () => {}, setBackgroundColor: async () => {} }),
}));

afterEach(() => {
  cleanup();
  api.isNative = false;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('shows macOS notification settings and saves a persistent floating alert', async () => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
    clear: () => { values.clear(); },
  });
  vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Macintosh');
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  api.isNative = true;

  render(<App />);
  await screen.findByText('Your focus space');
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  expect(screen.getByText('Desktop notifications')).toBeTruthy();
  expect(screen.getByText('macOS controls how long system notifications stay visible in System Settings.')).toBeTruthy();
  fireEvent.change(screen.getByRole('combobox', { name: 'Notification style' }), { target: { value: 'floating' } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Close notification' }), { target: { value: 'manual' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save preferences' }));

  await waitFor(async () => {
    const settings = (await api.bootstrap()).settings;
    expect([settings.notificationEnabled, settings.notificationDelivery, settings.notificationMode]).toEqual([true, 'floating', 'manual']);
  });

  const preview = vi.spyOn(api, 'previewNotification').mockResolvedValue();
  fireEvent.click(screen.getByRole('button', { name: 'Show a test notification' }));
  await waitFor(() => expect(preview).toHaveBeenCalledOnce());

  fireEvent.click(screen.getByRole('checkbox', { name: 'Notify me when a session ends' }));
  expect(screen.queryByRole('combobox', { name: 'Close notification' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Save preferences' }));
  await waitFor(async () => expect((await api.bootstrap()).settings.notificationEnabled).toBe(false));
});
