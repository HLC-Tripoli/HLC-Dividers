import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';

export async function registerHealthRoutes(app: FastifyInstance, pool: Pool) {
  app.get('/api/v1/health', async () => {
    return { status: 'ok', service: 'hlc-dividers' };
  });

  app.get('/api/v1/ready', async (_request, reply) => {
    try {
      await pool.query('SELECT 1');
      return { status: 'ready' };
    } catch {
      return reply.code(503).send({ status: 'not_ready' });
    }
  });
}
