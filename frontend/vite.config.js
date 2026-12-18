import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function localMailApiPlugin(env) {
  return {
    name: 'projectflow-local-mail-api',
    configureServer(server) {
      for (const key of [
        'APP_NAME',
        'API_URL',
        'VITE_API_TARGET',
        'APP_URL',
        'API_VERIFY_TIMEOUT_MS',
        'MAIL_MAX_BODY_BYTES',
        'MAIL_WEBHOOK_SECRET',
        'SMTP_HOST',
        'SMTP_PORT',
        'SMTP_SECURE',
        'SMTP_USER',
        'SMTP_PASS',
        'SMTP_FROM',
        'SMTP_CONNECTION_TIMEOUT_MS',
        'SMTP_GREETING_TIMEOUT_MS',
        'SMTP_SOCKET_TIMEOUT_MS',
      ]) {
        if (process.env[key] === undefined && env[key] !== undefined) {
          process.env[key] = env[key];
        }
      }

      server.middlewares.use('/api/send-credentials', async (req, res, next) => {
        try {
          const { default: handler } = await import('./api/send-credentials.js');
          await handler(req, res);
        } catch (err) {
          next(err);
        }
      });

      server.middlewares.use('/api/send-reset-email', async (req, res, next) => {
        try {
          const { default: handler } = await import('./api/send-reset-email.js');
          await handler(req, res);
        } catch (err) {
          next(err);
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiTarget = env.VITE_API_TARGET || 'http://localhost:4000';
  const parsedPort = Number(env.VITE_DEV_PORT);
  const devPort = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 5173;

  return {
    plugins: [react(), tailwindcss(), localMailApiPlugin(env)],
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            'react-vendor': ['react', 'react-dom', 'react-router-dom'],
            'query-vendor': ['@tanstack/react-query', 'zod'],
            'dnd-vendor': ['@dnd-kit/core', '@dnd-kit/sortable', '@dnd-kit/utilities'],
            'icons-vendor': ['lucide-react'],
          },
        },
      },
    },
    server: {
      port: devPort,
      proxy: {
        '/api': {
          target: apiTarget,
          changeOrigin: true,
        },
      },
    },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: './src/tests/setup.js',
    },
  };
});
