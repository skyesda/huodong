import { designMiddleware } from './server/designer.mjs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export default defineConfig({
  plugins: [
    react(),
    { name: 'eventdraft-designer', configureServer: designMiddleware, configurePreviewServer: designMiddleware },
    {
      name: 'standalone-scene',
      resolveId(id) {
        if (id === 'virtual:scene-viewer') return '\0' + id;
      },
      async load(id) {
        if (id !== '\0virtual:scene-viewer') return;
        const bundle = await build({
          entryPoints: ['src/scene/viewer.ts'],
          bundle: true,
          write: false,
          format: 'iife',
          minify: true,
          target: 'es2020',
          metafile: true,
          banner: { js: '/*' + readFileSync('node_modules/three/LICENSE', 'utf8') + '*/' },
        });
        for (const path of Object.keys(bundle.metafile.inputs))
          if (path.startsWith('src/')) this.addWatchFile(resolve(path));
        return 'export default ' + JSON.stringify(bundle.outputFiles[0].text);
      },
    },
  ],
  base: './',
  server: {
    port: 5173,
    host: '127.0.0.1',
    watch: { ignored: ['**/.playwright-cli/**', '**/dist/**', '**/tests/**', '**/output/**', '**/tmp/**'] },
  },
  preview: { port: 4173, host: '127.0.0.1' },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1600,
  },
});
