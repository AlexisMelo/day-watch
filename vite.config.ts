import { svelte } from '@sveltejs/vite-plugin-svelte';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const root = (file: string) => fileURLToPath(new URL(file, import.meta.url));

// Tauri attend le serveur de dev sur un port fixe.
export default defineConfig({
  plugins: [svelte()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: { ignored: ['**/src-tauri/**'] },
  },
  build: {
    target: 'chrome120',
    rolldownOptions: {
      input: {
        main: root('index.html'),
        settings: root('settings.html'),
      },
    },
  },
});
