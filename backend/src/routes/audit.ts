import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { createAuthGuards } from '../plugins/auth.js';

export async function registerAuditRoutes(app: FastifyInstance, pool: Pool) {
  const { requireAuth } = createAuthGuards(pool);

  app.get<{
    Querystring: { limit?: string; offset?: string; action?: string };
  }>('/api/v1/audit', { preHandler: requireAuth }, async (request) => {
    const limit = Math.min(200, Math.max(1, Number(request.query.limit ?? 50)));
    const offset = Math.max(0, Number(request.query.offset ?? 0));
    const action = request.query.action?.trim();

    const params: unknown[] = [];
    let where = '';
    if (action) {
      params.push(action);
      where = `WHERE action = $${params.length}`;
    }

    params.push(limit, offset);
    const { rows } = await pool.query(
      `SELECT id, user_id, username, action, entity_type, entity_id, details, ip_address, created_at
       FROM audit_logs
       ${where}
       ORDER BY created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    return { logs: rows };
  });
}
