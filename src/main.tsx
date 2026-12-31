import './styles/student.css';
import './styles/shared.css';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { attachGlobalRuntime, runtime } from './lib/runtime';
import './services/firebase';
import './services/sheetsService';

function restoreSpaRedirectFrom404(): void {
  try {
    let target = '';
    try {
      const stored = window.sessionStorage.getItem('de06_spa_redirect');
      if (stored) {
        window.sessionStorage.removeItem('de06_spa_redirect');
        target = stored;
      }
    } catch {
      // Ignore sessionStorage restrictions
    }

    if (!target) {
      const params = new URLSearchParams(window.location.search);
      const queryTarget = params.get('__spa_route');
      if (queryTarget) target = queryTarget;
    }

    if (
      target &&
      target.startsWith('/') && !target.startsWith('//') &&
      (target.length === 1 || /^\/[^/\\]/.test(target)) &&
      !/[\r\n\0]/.test(target)
    ) {
      window.history.replaceState(null, '', target);
    }
  } catch {
    // Ignore history restore errors
  }
}

restoreSpaRedirectFrom404();
attachGlobalRuntime();

if (
  !runtime.isInAppBrowser() &&
  typeof navigator !== 'undefined' &&
  'serviceWorker' in navigator &&
  typeof location !== 'undefined' &&
  location.protocol === 'https:'
) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}
