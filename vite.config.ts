import { fileURLToPath } from 'node:url';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';
import { libraryPlugin } from './server/plugin.ts';

export default defineConfig({
  base: './',
  plugins: [svelte(), libraryPlugin(fileURLToPath(new URL('./library', import.meta.url)))],
  server: { host: '127.0.0.1', port: 5180, watch: { ignored: ['**/library/**'] } },
  test: { include: ['test/**/*.test.ts'] },
});
