// First, so that the order of the style layers is the same in each build
import './index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { registerServiceWorker } from './services/pwa/registerSw';
import { reloadOnNewVersion } from './services/pwa/reloadOnNewVersion';

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root element #root not found.');
}

reloadOnNewVersion();

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

registerServiceWorker();
