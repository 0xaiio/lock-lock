import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { programLab } from './server/programLab';

export default defineConfig({
  plugins: [react(), programLab()],
  base: './',
  build: {
    target: 'es2022',
    outDir: 'dist',
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['src/test/setup.ts'],
    reporters: 'default',
  },
});
