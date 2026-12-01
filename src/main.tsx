import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { NotificationWindow } from './NotificationWindow';
import { WidgetWindow } from './WidgetWindow';
import './styles.css';
import './timerThemes.css';
import './widget.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>{new URLSearchParams(window.location.search).has('widget') ? <WidgetWindow /> : new URLSearchParams(window.location.search).has('notification') ? <NotificationWindow /> : <App />}</React.StrictMode>,
);
