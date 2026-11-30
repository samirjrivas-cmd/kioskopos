import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import fs from 'fs';

function collectDistFiles(dir: string, baseDir: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectDistFiles(fullPath, baseDir));
    } else {
      const rel = `/${path.relative(baseDir, fullPath).replace(/\\/g, '/')}`;
      if (rel !== '/sw.js' && !rel.endsWith('.map')) {
        results.push(rel);
      }
    }
  }
  return results;
}

function kioskoPwaPrecachePlugin(): Plugin {
  return {
    name: 'kioskopos-pwa-precache',
    apply: 'build',
    closeBundle() {
      const distDir = path.resolve(__dirname, 'dist');
      const swPath = path.join(distDir, 'sw.js');
      if (!fs.existsSync(swPath)) return;

      const assets = Array.from(new Set(['/', '/index.html', ...collectDistFiles(distDir, distDir)]));
      const version = `v${Date.now()}`;
      const raw = fs.readFileSync(swPath, 'utf8');
      const compiled = raw
        .replace('__KIOSKOPOS_CACHE_VERSION__', version)
        .replace('__KIOSKOPOS_PRECACHE_ASSETS__', JSON.stringify(assets));

      fs.writeFileSync(swPath, compiled, 'utf8');
    },
  };
}

export default defineConfig({
  plugins: [react(), kioskoPwaPrecachePlugin()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'react-router-dom'],
          charts: ['recharts'],
          scanner: ['html5-qrcode'],
          supabase: ['@supabase/supabase-js'],
        },
      },
    },
  },
});
