// Vite for Playwright runs: same app, but on port 5180 and proxied to the isolated e2e backend (port 5055),
// so tests never touch the developer's own servers or database.
import { mergeConfig } from 'vite';
import base from '../vite.config.js';

const target = process.env.E2E_API_TARGET || 'http://127.0.0.1:5055';

export default mergeConfig(base, {
  server: {
    port: 5180,
    strictPort: true,
    proxy: {
      '/api': { target, changeOrigin: true },
      '/uploads': { target, changeOrigin: true },
      '/socket.io': { target, ws: true, changeOrigin: true }
    }
  }
});
