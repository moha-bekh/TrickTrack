import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './index.css';

import { isNative } from './native';

// Hors ligne : service worker pour la PWA. Dans l'app native, les fichiers sont déjà embarqués.
if (!isNative) void import('virtual:pwa-register').then(({ registerSW }) => registerSW({ immediate: true }));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
