import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/__tests__/setup.ts'],
    css: false,
    include: ['src/__tests__/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      include: [
        'src/domain/**/*.ts',
        'src/config/teamColors.ts',
        'src/config/clubCrests.ts',
        'src/utils/assetUrl.ts',
        'src/utils/icsExport.ts',
        'src/utils/lineupRules.ts',
        'src/utils/playerStats.ts',
        'src/services/data/localAdapter.ts',
        'src/services/data/offlineQueue.ts',
        'src/services/auth/pinAuth.ts',
        'src/config/clubConfig.ts',
      ],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 80,
        statements: 80,
      },
    },
  },
});
