import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';
import { beforeEach, vi } from 'vitest';

// The first load of a page can take some seconds on a busy computer. These are
// limits only: a test that works does not take longer.
configure({ asyncUtilTimeout: 10_000 });
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

// Vitest also reads .env.local. Without the Firebase keys the app stays in local
// mode, so no unit test can reach the live database of the club.
for (const name of Object.keys(process.env)) {
  if (name.startsWith('VITE_FIREBASE_')) process.env[name] = '';
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

// jsdom has no layout, media-query engine or scrolling methods.
if (typeof Element !== 'undefined') {
  if (typeof Element.prototype.scrollIntoView !== 'function') {
    Element.prototype.scrollIntoView = () => undefined;
  }
  if (typeof Element.prototype.scrollTo !== 'function') {
    Element.prototype.scrollTo = () => undefined;
  }
}

if (typeof window !== 'undefined' && typeof window.matchMedia !== 'function') {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string): MediaQueryList => {
      const minMatch = /\(min-width:\s*(\d+(?:\.\d+)?)px\)/.exec(query);
      const maxMatch = /\(max-width:\s*(\d+(?:\.\d+)?)px\)/.exec(query);
      const width = window.innerWidth || 1024;
      let matches = false;
      if (minMatch && maxMatch) {
        matches = width >= Number(minMatch[1]) && width <= Number(maxMatch[1]);
      } else if (minMatch) {
        matches = width >= Number(minMatch[1]);
      } else if (maxMatch) {
        matches = width <= Number(maxMatch[1]);
      }
      return {
        matches,
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      };
    },
  });
}

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
