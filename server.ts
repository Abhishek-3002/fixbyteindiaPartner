import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { authRouter } from './src/server/routes/authRoutes.ts';
import { crmRouter } from './src/server/routes/crmRoutes.ts';
import { financeRouter } from './src/server/routes/financeRoutes.ts';
import { opsRouter, publicRouter } from './src/server/routes/opsRoutes.ts';
import { paymentRouter, webhookRouter } from './src/server/routes/paymentRoutes.ts';
import { websiteSyncRouter } from './src/server/routes/websiteSyncRoutes.ts';
import {
  cmsPublicRouter,
  staffWorkspaceRouter,
  superAdminRouter,
} from './src/server/routes/superAdminRoutes.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const isProd = process.env.NODE_ENV === 'production';

  app.set('trust proxy', 1);
  app.use(
    express.json({
      limit: '2mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
      },
    }),
  );

  // Secure HTTP headers (avoiding X-Frame-Options so AI Studio preview iframe works cleanly)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'fixbyte-india-os' });
  });

  // Signed External Webhooks & Website Integration
  app.use('/api/webhooks', webhookRouter);
  app.use('/api/integrations/website', websiteSyncRouter);

  // API Routes
  app.use('/api/auth', authRouter);
  app.use('/api/public', publicRouter);
  app.use('/api/public', cmsPublicRouter);
  app.use('/api/super-admin', superAdminRouter);
  app.use('/api/staff-workspace', staffWorkspaceRouter);
  app.use('/api', paymentRouter);
  app.use('/api', crmRouter);
  app.use('/api', financeRouter);
  app.use('/api', opsRouter);

  // Unknown API route returns JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Global JSON error handler for malformed request bodies or uncaught API errors
  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.path.startsWith('/api')) {
      const status =
        typeof (err as { status?: number })?.status === 'number'
          ? (err as { status: number }).status
          : 500;
      const isBadJson =
        err instanceof SyntaxError && status === 400 && 'body' in (err as object);
      if (!isBadJson) {
        console.error('Unhandled API error:', err);
      }
      res.status(status).json({
        error: isBadJson
          ? 'Invalid JSON request payload.'
          : 'Unexpected server error. Please try again.',
      });
      return;
    }
    next(err);
  });

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT ?? 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`FIXBYTE INDIA server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Server boot failed:', err);
  process.exit(1);
});
