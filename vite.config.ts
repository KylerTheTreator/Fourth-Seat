import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import pkg from './package.json' with { type: 'json' };
import { serviceWorker } from './scripts/sw-plugin.mjs';

// `base: './'` keeps every asset URL relative so the build works under any GitHub Pages sub-path.
export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [react(), serviceWorker({ template: 'src/app/pwa/sw.template.js', publicDir: 'public' })],
  build: { target: 'es2022' },
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
