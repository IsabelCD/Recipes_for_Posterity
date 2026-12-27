import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Client-side SPA only — no SSR, no backend. Suitable for static hosting
// (e.g. Firebase Hosting) once built to dist/.
export default defineConfig({
  plugins: [react()],
  // Pre-bundling moves its script away from the .wasm file it loads by
  // relative URL, which breaks it on the dev server (builds are unaffected).
  optimizeDeps: { exclude: ['@jsquash/webp'] },
});
