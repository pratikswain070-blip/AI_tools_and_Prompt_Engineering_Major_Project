import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { config, resolveProvider } from './config.js';
import { createRateLimiter } from './middleware/rateLimiter.js';
import batchRoutes from './routes/batch.js';
import documentRoutes from './routes/documents.js';
import generateRoutes from './routes/generate.js';
import healthRoutes from './routes/health.js';

export function createApp() {
  const app = express();

  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(
    cors({
      origin: config.clientOrigin,
      methods: ['GET', 'POST', 'DELETE'],
    })
  );
  app.use(express.json({ limit: '2mb' }));

  // Apply sliding-window rate limiting to all API routes
  app.use('/api', createRateLimiter());

  app.use('/api/health', healthRoutes);
  app.use('/api', generateRoutes);
  app.use('/api/documents', documentRoutes);
  app.use('/api/batch', batchRoutes);

  // Serve built React frontend if present
  if (fs.existsSync(config.paths.clientDist)) {
    app.use(express.static(config.paths.clientDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      return res.sendFile(path.join(config.paths.clientDist, 'index.html'));
    });
  }

  // Centralized error handler (never leaks stack traces in production)
  app.use((err, _req, res, _next) => {
    const status = err.status || 500;
    const message = err.message || 'Internal server error.';
    if (process.env.NODE_ENV !== 'test') {
      console.error('[DocForge Server Error]', message);
    }
    res.status(status).json({ error: message });
  });

  return app;
}

// Start HTTP server only when executed directly (not when imported by tests)
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);

if (isDirectRun) {
  const app = createApp();
  const provider = resolveProvider();
  const activeModel =
    provider === 'groq'
      ? config.groqModel
      : provider === 'anthropic'
        ? config.anthropicModel
        : config.geminiModel;
  const hasKey =
    provider === 'groq'
      ? Boolean(config.groqApiKey)
      : provider === 'anthropic'
        ? Boolean(config.anthropicApiKey)
        : Boolean(config.geminiApiKey);

  app.listen(config.port, () => {
    console.log(`DocForge AI server listening on http://localhost:${config.port}`);
    console.log(
      `Provider: ${provider} | Model: ${activeModel} | Groq Backup/Verifier: ${
        config.groqApiKey ? 'Enabled' : 'Not set'
      } | Mode: ${
        config.demoMode ? 'DEMO MODE (local deterministic)' : hasKey ? 'Live API' : 'NO API KEY SET'
      }`
    );
  });
}
