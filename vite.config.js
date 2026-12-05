import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Polling mencegah crash EBUSY file watcher di Windows saat file disimpan.
  server: { port: 5173, watch: { usePolling: true, interval: 300 } },
});
