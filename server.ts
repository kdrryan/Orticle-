import 'dotenv/config';
import http from 'http';
import path from 'path';
import express from 'express';
import { seedDatabase } from './src/db/seed.ts';
import { attachSession, verifySameOrigin } from './src/server/middleware/auth.ts';
import authRoutes from './src/server/routes/auth.ts';
import liveRoutes from './src/server/routes/live.ts';
import playRoutes from './src/server/routes/play.ts';
import quizzesRoutes from './src/server/routes/quizzes.ts';
import resultsRoutes from './src/server/routes/results.ts';
import uploadRoutes from './src/server/routes/uploads.ts';
import { fail } from './src/server/utils/response.ts';
import { attachLiveWebSocketServer } from './src/server/ws/live-hub.ts';

async function startServer(): Promise<void> {
  await seedDatabase();

  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '1mb' }));
  app.use(verifySameOrigin);
  app.use(attachSession);

  // API routes
  app.use('/api/auth', authRoutes);
  app.use('/api/uploads', uploadRoutes);
  app.use('/api/quizzes', quizzesRoutes);
  app.use('/api/play', playRoutes);
  app.use('/api/results', resultsRoutes);
  app.use('/api/live', liveRoutes);

  // Unknown API fallback
  app.use('/api', (_req, res) => {
    fail(res, 'NOT_FOUND', 'Endpoint API tidak ditemukan.', 404);
  });

  const server = http.createServer(app);
  attachLiveWebSocketServer(server);

  const isProd = process.env['NODE_ENV'] === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve('./dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env['PORT'] || 3000);
  server.listen(port, '0.0.0.0', () => {
    console.log(`Orticle Kuis server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((error) => {
  console.error('Failed to start Orticle Kuis server:', error);
  process.exit(1);
});
