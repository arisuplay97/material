import fs from 'fs';
import path from 'path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

import runtimeErrorOverlay from '@replit/vite-plugin-runtime-error-modal';

// Load .env from root workspace if available
const envPath = path.resolve(import.meta.dirname, '../../.env');
if (fs.existsSync(envPath)) {
  const content = fs.readFileSync(envPath, 'utf8');
  content.split('\n').forEach((line) => {
    const parts = line.split('=');
    if (parts.length >= 2) {
      const key = parts[0].trim();
      const val = parts.slice(1).join('=').trim().replace(/^['"]|['"]$/g, '');
      if (key) {
        process.env[key] = val;
      }
    }
  });
}

const LOCAL_API_ROUTES: Record<string, string> = {
  '/api/gis/pelanggan': 'gis/pelanggan.ts',
  '/api/pelanggan': 'gis/pelanggan.ts',
  '/api/gis/wilayah': 'gis/wilayah.ts',
  '/api/wilayah': 'gis/wilayah.ts',
  '/api/gis/pipa': 'gis/pipa.ts',
  '/api/auth': 'auth.ts',
  '/api/users': 'users.ts',
  '/api/nrw': 'nrw.ts',
  '/api/distribusi': 'distribusi.ts',
};

function localApiPlugin() {
  return {
    name: 'local-api-handler',
    configureServer(server: any) {
      server.middlewares.use(async (req: any, res: any, next: any) => {
        const url = req.url ? req.url.split('?')[0] : '';
        const file = LOCAL_API_ROUTES[url];
        if (!file) return next();
        try {
          const apiModule = await server.ssrLoadModule(path.resolve(import.meta.dirname, '../../api', file));
          const handler = apiModule.default || apiModule;
          const customRes = {
            setHeader(k: string, v: string) { res.setHeader(k, v); },
            status(code: number) { res.statusCode = code; return this; },
            json(data: any) {
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify(data));
            },
            end() { res.end(); },
          };
          if (req.method === 'GET') {
            await handler(req, customRes);
          } else {
            let body = '';
            req.on('data', (chunk: any) => { body += chunk; });
            req.on('end', () => {
              req.body = body;
              Promise.resolve(handler(req, customRes)).catch((e: any) => {
                console.error('Local API error:', e);
                res.statusCode = 500;
                res.end(JSON.stringify({ ok: false, error: 'Local API error' }));
              });
            });
          }
        } catch (e: any) {
          console.error('Local API error:', e);
          res.statusCode = 500;
          res.end(JSON.stringify({ ok: false, error: 'Local API error' }));
        }
      });
    },
  };
}

const rawPort = process.env.PORT || '5000';
const port = Number(rawPort);
const localApiTarget = process.env.PDAM_LOCAL_GIS_API;

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const basePath = process.env.BASE_PATH || '/';

export default defineConfig({
  base: basePath,
  plugins: [
    react(),
    tailwindcss(),
    ...(localApiTarget ? [] : [localApiPlugin()]),
    ...(process.env.NODE_ENV !== 'production' &&
    process.env.REPL_ID !== undefined
      ? [
          runtimeErrorOverlay(),
          await import('@replit/vite-plugin-cartographer').then((m) =>
            m.cartographer({
              root: path.resolve(import.meta.dirname, '..'),
            }),
          ),
          await import('@replit/vite-plugin-dev-banner').then((m) =>
            m.devBanner(),
          ),
        ]
      : []),
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
      '@assets': path.resolve(
        import.meta.dirname,
        '..',
        '..',
        'attached_assets',
      ),
    },
    dedupe: ['react', 'react-dom', 'three'],
  },
  optimizeDeps: {
    exclude: ['maplibre-gl'],
  },
  root: path.resolve(import.meta.dirname),
  build: {
    outDir: path.resolve(import.meta.dirname, 'dist/public'),
    emptyOutDir: true,
  },
  server: {
    port,
    strictPort: true,
    host: '0.0.0.0',
    allowedHosts: true,
    hmr: {
      overlay: false,
    },
    proxy: localApiTarget ? { '/api': { target: localApiTarget, changeOrigin: true } } : undefined,
    fs: {
      strict: true,
    },
  },
  preview: {
    port,
    host: '0.0.0.0',
    allowedHosts: true,
  },
});
