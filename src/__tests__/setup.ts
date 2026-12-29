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
