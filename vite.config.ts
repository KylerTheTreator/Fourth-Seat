import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import pkg from './package.json' with { type: 'json' };
import { serviceWorker } from './scripts/sw-plugin.mjs';

// `base: './'` keeps every asset URL relative so the build works under any GitHub Pages sub-path.
export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [react(), serviceWorker({ template: 'src/app/pwa/sw.template.js', publicDir: 'public' })],
  build: {
    target: 'es2022',
    rolldownOptions: {
      // The card library's index re-exports its screens next to `listCards`. Saying that the index itself does nothing
      // when imported lets the screens stay out of the first download (see src/app/components/lazy.tsx).
      treeshake: { moduleSideEffects: [{ test: /[\\/]features[\\/]cards[\\/]index\.tsx$/, sideEffects: false }] },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
    // Some whole-game tests take several seconds on a slow or busy machine (the deploy workflow runs them too).
    testTimeout: 30_000,
  },
});
