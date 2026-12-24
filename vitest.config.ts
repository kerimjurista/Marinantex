import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  oxc: { jsx: {runtime:"automatic"} },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
  resolve: {
    alias: {
      // Case-insensitive macOS volumes also match the legacy Input.js.
      '@/components/ui/input': path.resolve(__dirname, 'components/ui/input.tsx'),
      '@': path.resolve(__dirname, '.'),
    },
  },
});
