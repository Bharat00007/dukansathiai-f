import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  resolve: {
    // '/src' is resolved from the project root by Vite.
    alias: { '@': '/src' },
  },
  build: {
    target: 'es2020',
    rollupOptions: {
      // React and the data libraries change rarely: one cached chunk, separate from the app code
      output: { manualChunks: { react: ['react', 'react-dom', 'react-router-dom'], data: ['@tanstack/react-query', 'zustand'] } },
    },
  },
  server: {
    // test and Lighthouse reports are written inside frontend/; they are not app code
    watch: { ignored: ['**/e2e-report/**', '**/lighthouse/**', '**/test-results/**', '**/e2e/.auth/**'] },
    port: 5173,
    // Forward API calls to the Node.js API during development.
    proxy: { '/api': 'http://localhost:8080', '/health': 'http://localhost:8080' },
  },
});
