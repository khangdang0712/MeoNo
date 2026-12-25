import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Khi dev: client chạy ở 5173, WebSocket được proxy sang server (mặc định 8787).
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    proxy: { '/ws': { target: `ws://localhost:${process.env.MEO_NO_PORT ?? 8787}`, ws: true } },
  },
  build: { outDir: 'dist', emptyOutDir: true },
});
