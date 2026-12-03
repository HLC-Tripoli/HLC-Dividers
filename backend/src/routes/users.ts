import argon2 from 'argon2';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { recordAudit } from '../lib/audit.js';
import { createAuthGuards } from '../plugins/auth.js';

export async function registerUserRoutes(app: FastifyInstance, pool: Pool) {
  const { requireAuth } = createAuthGuards(pool);

  app.get('/api/v1/users', { preHandler: requireAuth }, async () => {
    const { rows } = await pool.query(
      `SELECT id, username, full_name, role, permissions, is_active, created_at, updated_at
       FROM users
       ORDER BY id ASC`
    );
    return {
      users: rows.map((u) => ({
        id: u.id,
        username: u.username,
        fullName: u.full_name,
        role: u.role,
        permissions: Array.isArray(u.permissions) ? u.permissions : [],
        isActive: u.is_active,
        createdAt: u.created_at,
        updatedAt: u.updated_at,
      })),
    };
  });

  app.post<{
    Body: {
      username?: string;
      fullName?: string;
      password?: string;
      role?: 'admin' | 'user';
    };
  }>('/api/v1/users', { preHandler: requireAuth }, async (request, reply) => {
    const username = (request.body?.username ?? '').trim();
    const fullName = (request.body?.fullName ?? '').trim();
    const password = request.body?.password ?? '';
    const role = request.body?.role === 'admin' ? 'admin' : 'user';

    if (username.length < 3 || username.length > 64) {
      return reply.code(400).send({ error: 'اسم المستخدم يجب أن يكون بين 3 و 64 حرفاً' });
    }
    if (fullName.length < 2 || fullName.length > 150) {
      return reply.code(400).send({ error: 'الاسم الكامل مطلوب' });
    }
    if (password.length < 8) {
      return reply.code(400).send({ error: 'كلمة المرور يجب أن تكون 8 أحرف على الأقل' });
    }

    const passwordHash = await argon2.hash(password);

    try {
      const { rows } = await pool.query(
        `INSERT INTO users (username, full_name, password_hash, role, permissions)
         VALUES ($1, $2, $3, $4, '[]'::jsonb)
         RETURNING id, username, full_name, role, permissions, is_active, created_at`,
        [username, fullName, passwordHash, role]
      );

      const created = rows[0];
      await recordAudit(pool, {
        userId: request.authUser?.id,
        username: request.authUser?.username,
        action: 'CREATE_USER',
        entityType: 'user',
        entityId: String(created.id),
        details: { username: created.username, role: created.role },
        ipAddress: request.ip,
      });

      return reply.code(201).send({
        user: {
          id: created.id,
          username: created.username,
          fullName: created.full_name,
          role: created.role,
          permissions: [],
          isActive: created.is_active,
          createdAt: created.created_at,
        },
      });
    } catch (err: unknown) {
      const pgErr = err as { code?: string };
      if (pgErr.code === '23505') {
        return reply.code(409).send({ error: 'اسم المستخدم مستخدم بالفعل' });
      }
      throw err;
    }
  });

  app.patch<{
    Params: { id: string };
    Body: {
      fullName?: string;
      role?: 'admin' | 'user';
      isActive?: boolean;
      password?: string;
    };
  }>('/api/v1/users/:id', { preHandler: requireAuth }, async (request, reply) => {
    const userId = Number(request.params.id);
    if (!Number.isInteger(userId) || userId <= 0) {
      return reply.code(400).send({ error: 'معرف المستخدم غير صالح' });
    }

    const updates: string[] = [];
    const values: unknown[] = [];
    let idx = 1;

    if (request.body?.fullName !== undefined) {
      const fullName = request.body.fullName.trim();
      if (fullName.length < 2 || fullName.length > 150) {
        return reply.code(400).send({ error: 'الاسم الكامل يجب أن يكون بين 2 و 150 حرفاً' });
      }
      updates.push(`full_name = $${idx++}`);
      values.push(fullName);
    }
    if (request.body?.role !== undefined) {
      updates.push(`role = $${idx++}`);
      values.push(request.body.role === 'admin' ? 'admin' : 'user');
    }
    if (request.body?.isActive !== undefined) {
      const nextActive = Boolean(request.body.isActive);
      if (request.authUser?.id === userId && !nextActive) {
        return reply.code(400).send({ error: 'لا يمكنك تعطيل حسابك الحالي' });
      }
      updates.push(`is_active = $${idx++}`);
      values.push(nextActive);
    }
    if (request.body?.password) {
      if (request.body.password.length < 8) {
        return reply.code(400).send({ error: 'كلمة المرور يجب أن تكون 8 أحرف على الأقل' });
      }
      updates.push(`password_hash = $${idx++}`);
      values.push(await argon2.hash(request.body.password));
    }

    if (updates.length === 0) {
      return reply.code(400).send({ error: 'لا توجد بيانات للتحديث' });
    }

    updates.push(`updated_at = NOW()`);
    values.push(userId);

    const { rows } = await pool.query(
      `UPDATE users SET ${updates.join(', ')} WHERE id = $${idx}
       RETURNING id, username, full_name, role, permissions, is_active, updated_at`,
      values
    );

    if (!rows[0]) {
      return reply.code(404).send({ error: 'المستخدم غير موجود' });
    }

    if (request.body?.isActive === false || request.body?.password) {
      await pool.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
    }

    await recordAudit(pool, {
      userId: request.authUser?.id,
      username: request.authUser?.username,
      action: 'UPDATE_USER',
      entityType: 'user',
      entityId: String(userId),
      details: {
        role: rows[0].role,
        isActive: rows[0].is_active,
        passwordChanged: Boolean(request.body?.password),
      },
      ipAddress: request.ip,
    });

    const u = rows[0];
    return {
      user: {
        id: u.id,
        username: u.username,
        fullName: u.full_name,
        role: u.role,
        permissions: [],
        isActive: u.is_active,
        updatedAt: u.updated_at,
      },
    };
  });

  app.delete<{ Params: { id: string } }>(
    '/api/v1/users/:id',
    { preHandler: requireAuth },
    async (request, reply) => {
      const userId = Number(request.params.id);
      if (!Number.isInteger(userId) || userId <= 0) {
        return reply.code(400).send({ error: 'معرف المستخدم غير صالح' });
      }
      if (request.authUser?.id === userId) {
        return reply.code(400).send({ error: 'لا يمكنك حذف حسابك الحالي' });
      }

      const { rowCount } = await pool.query('DELETE FROM users WHERE id = $1', [userId]);
      if (!rowCount) {
        return reply.code(404).send({ error: 'المستخدم غير موجود' });
      }

      await recordAudit(pool, {
        userId: request.authUser?.id,
        username: request.authUser?.username,
        action: 'DELETE_USER',
        entityType: 'user',
        entityId: String(userId),
        ipAddress: request.ip,
      });

      return { ok: true };
    }
  );
}
