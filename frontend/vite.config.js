import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: 'frontend',
  base: '/react-battle/',
  plugins: [react()],
  build: {
    outDir: '../public/react-battle',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        // On its own, or it is folded into a file every visit downloads. Only the Arena Lab reads it;
        // the game asks the server for the same list.
        manualChunks: (id) => id.endsWith('/visual-asset-catalog.js') ? 'art-catalog' : id.includes('vite/preload-helper') ? 'loader' : undefined,
      },
    },
  },
});
