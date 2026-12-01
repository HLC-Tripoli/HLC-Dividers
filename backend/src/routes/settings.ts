import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { recordAudit } from '../lib/audit.js';
import { createAuthGuards } from '../plugins/auth.js';

export async function registerSettingsRoutes(app: FastifyInstance, pool: Pool) {
  const { requireAuth } = createAuthGuards(pool);

  app.get('/api/v1/settings', { preHandler: requireAuth }, async () => {
    const { rows } = await pool.query<{ key: string; value: unknown }>(
      `SELECT key, value FROM system_settings ORDER BY key ASC`
    );
    const settings: Record<string, unknown> = {};
    for (const row of rows) {
      settings[row.key] = row.value;
    }
    return { settings };
  });

  app.put<{
    Body: {
      system_name?: string;
      default_language?: 'ar' | 'en';
      session_timeout_hours?: number;
    };
  }>('/api/v1/settings', { preHandler: requireAuth }, async (request) => {
    const entries: Array<[string, unknown]> = [];
    if (request.body?.system_name !== undefined) {
      entries.push(['system_name', String(request.body.system_name).trim()]);
    }
    if (request.body?.default_language !== undefined) {
      entries.push([
        'default_language',
        request.body.default_language === 'en' ? 'en' : 'ar',
      ]);
    }
    if (request.body?.session_timeout_hours !== undefined) {
      const hours = Math.max(1, Math.min(720, Number(request.body.session_timeout_hours) || 24));
      entries.push(['session_timeout_hours', hours]);
    }

    for (const [key, value] of entries) {
      await pool.query(
        `INSERT INTO system_settings (key, value, updated_at)
         VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
        [key, JSON.stringify(value)]
      );
    }

    await recordAudit(pool, {
      userId: request.authUser?.id,
      username: request.authUser?.username,
      action: 'UPDATE_SETTINGS',
      entityType: 'settings',
      details: Object.fromEntries(entries),
      ipAddress: request.ip,
    });

    const { rows } = await pool.query<{ key: string; value: unknown }>(
      `SELECT key, value FROM system_settings ORDER BY key ASC`
    );
    const settings: Record<string, unknown> = {};
    for (const row of rows) {
      settings[row.key] = row.value;
    }
    return { settings };
  });
}
