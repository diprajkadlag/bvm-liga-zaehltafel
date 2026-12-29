import { spawnSync } from 'node:child_process';

const isWin = process.platform === 'win32';

function runStep(label, args, extraEnv = {}) {
  console.log(`\n=== ${label} ===`);
  const res = isWin
    ? spawnSync('cmd.exe', ['/d', '/s', '/c', 'npm', ...args], {
        stdio: 'inherit',
        env: { ...process.env, ...extraEnv },
      })
    : spawnSync('npm', args, {
        stdio: 'inherit',
        env: { ...process.env, ...extraEnv },
      });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

runStep('1/5 Typecheck', ['run', 'typecheck']);
runStep('2/5 ESLint', ['run', 'lint']);
runStep('3/5 Vitest Unit Tests + 80% Coverage Gate', ['run', 'test:coverage']);
// Build strictly in Zero-Backend Local Mode so E2E tests never leak local Firebase .env.local credentials
runStep('4/5 Production Build (Local Mode for E2E)', ['run', 'build'], {
  VITE_BASE_PATH: './',
  VITE_FIREBASE_API_KEY: '',
  VITE_FIREBASE_AUTH_DOMAIN: '',
  VITE_FIREBASE_PROJECT_ID: '',
  VITE_FIREBASE_STORAGE_BUCKET: '',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '',
  VITE_FIREBASE_APP_ID: '',
});
runStep('5/5 Playwright E2E Suite (Desktop + Mobile)', ['run', 'test:e2e']);
console.log('\nALL QA GATES PASSED.');
