import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import Fastify from 'fastify';
import type { Pool } from 'pg';
import type { AppConfig } from './config.js';
import { registerAuditRoutes } from './routes/audit.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerHealthRoutes } from './routes/health.js';
import { registerSettingsRoutes } from './routes/settings.js';
import { registerUserRoutes } from './routes/users.js';

export async function buildApp(pool: Pool, config: AppConfig) {
  const app = Fastify({
    logger: config.nodeEnv !== 'test',
    trustProxy: true,
  });

  await app.register(cookie, {
    secret: config.cookieSecret,
  });

  await app.register(rateLimit, {
    max: 200,
    timeWindow: '1 minute',
  });

  await registerHealthRoutes(app, pool);
  await registerAuthRoutes(app, pool, config);
  await registerUserRoutes(app, pool);
  await registerSettingsRoutes(app, pool);
  await registerAuditRoutes(app, pool);

  return app;
}
