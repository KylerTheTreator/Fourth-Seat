import type { Plugin } from 'vite';

export function serviceWorker(options: { template: string; publicDir: string }): Plugin;
