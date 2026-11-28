import { defineConfig } from 'vite';
export default defineConfig({
  base: './',
  build: { target: 'esnext', assetsDir: 'bundle', chunkSizeWarningLimit: 2000 },
  server: { port: 5173 },
  optimizeDeps: { include: ['@mediapipe/tasks-vision'] },
});
