import { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { Bell, X } from '@phosphor-icons/react';

type Notice = { title: string; body: string; mode: 'timed' | 'manual'; seconds: number; theme: 'system' | 'light' | 'dark' };

export function NotificationWindow() {
  const [notice, setNotice] = useState<Notice | null>(null);
  const timeout = useRef<number | undefined>(undefined);

  useEffect(() => {
    document.body.classList.add('notification-window-body');
    let active = true;
    let unlisten: (() => void) | undefined;
    void listen<Notice>('notification-show', (event) => {
      if (!active) return;
      window.clearTimeout(timeout.current);
      document.documentElement.dataset.theme = event.payload.theme === 'system'
        ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
        : event.payload.theme;
      setNotice(event.payload);
      if (event.payload.mode === 'timed') {
        timeout.current = window.setTimeout(() => { void invoke('dismiss_notification'); }, event.payload.seconds * 1000);
      }
    }).then((off) => { if (active) unlisten = off; else off(); });
    return () => {
      active = false;
      unlisten?.();
      window.clearTimeout(timeout.current);
      document.body.classList.remove('notification-window-body');
    };
  }, []);

  return <div className="desktop-notification" role="alert">
    <button type="button" className="desktop-notification-open" onClick={() => { window.clearTimeout(timeout.current); void invoke('open_from_notification'); }} aria-label="Open My Neighbor Pomodoro">
      <span className="desktop-notification-icon"><Bell size={22} weight="fill" /></span>
      <span className="desktop-notification-copy"><strong>{notice?.title ?? 'My Neighbor Pomodoro'}</strong><span>{notice?.body ?? ''}</span></span>
    </button>
    <button type="button" className="desktop-notification-close" onClick={() => { window.clearTimeout(timeout.current); void invoke('dismiss_notification'); }} aria-label="Close notification"><X size={18} /></button>
  </div>;
}
