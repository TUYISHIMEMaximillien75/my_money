import type { IncomingMessage, ServerResponse } from 'node:http';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { config as loadDotenv } from 'dotenv';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

function localApiDevPlugin(): Plugin {
  return {
    name: 'local-vercel-api-dev',
    configureServer(server) {
      loadDotenv();
      server.middlewares.use(async (req: IncomingMessage, res: ServerResponse, next) => {
        const url = req.url ?? '';
        const pathname = url.split('?')[0];

        if (!pathname.startsWith('/api/')) {
          return next();
        }

        let modulePath: string | null = null;
        if (pathname === '/api/auth/login') {
          modulePath = '/api/auth/login.ts';
        } else if (pathname === '/api/auth/logout') {
          modulePath = '/api/auth/logout.ts';
        } else if (pathname === '/api/auth/session') {
          modulePath = '/api/auth/session.ts';
        } else if (pathname === '/api/expenses') {
          modulePath = '/api/expenses.ts';
        } else if (/^\/api\/expenses\/[^/]+$/.test(pathname)) {
          modulePath = '/api/expenses/[id].ts';
        } else if (pathname === '/api/limits') {
          modulePath = '/api/limits.ts';
        } else if (/^\/api\/limits\/[^/]+$/.test(pathname)) {
          modulePath = '/api/limits/[id].ts';
        } else if (pathname === '/api/wallet') {
          modulePath = '/api/wallet.ts';
        } else if (/^\/api\/wallet\/[^/]+$/.test(pathname)) {
          modulePath = '/api/wallet/[id].ts';
        }

        if (!modulePath) {
          res.statusCode = 404;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: 'API route not found' }));
          return;
        }

        try {
          const mod = await server.ssrLoadModule(modulePath);
          await mod.default(req, res);
        } catch (err) {
          console.error('Dev API error:', err);
          if (!res.headersSent) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(
              JSON.stringify({
                error: err instanceof Error ? err.message : 'Internal server error',
              })
            );
          }
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    localApiDevPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'favicon.svg',
        'icons/apple-touch-icon.png',
        'icons/icon-192.png',
        'icons/icon-512.png',
        'icons/icon-maskable-512.png',
      ],
      manifest: {
        name: 'My Money — Expense Tracker',
        short_name: 'My Money',
        description: 'Fast, simple, private personal expense tracker in RWF.',
        theme_color: '#16a34a',
        background_color: '#f8fafc',
        display: 'standalone',
        orientation: 'portrait-primary',
        scope: '/',
        start_url: '/',
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: '/icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webmanifest}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/api/'),
            handler: 'NetworkOnly',
          },
        ],
      },
    }),
  ],
});
