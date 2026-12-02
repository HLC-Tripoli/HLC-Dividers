import crypto from 'node:crypto';
import argon2 from 'argon2';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Pool } from 'pg';
import type { AppConfig } from '../config.js';
import { recordAudit } from '../lib/audit.js';
import { SESSION_COOKIE_NAME, createAuthGuards } from '../plugins/auth.js';

function resolveCookieSecure(request: { headers: Record<string, unknown>; protocol?: string }, config: AppConfig): boolean {
  if (typeof config.cookieSecure === 'boolean') return config.cookieSecure;
  const proto = String(request.headers['x-forwarded-proto'] ?? request.protocol ?? 'http');
  return proto.split(',')[0]?.trim().toLowerCase() === 'https';
}

function setSessionCookie(
  reply: FastifyReply,
  sessionId: string,
  ttlHours: number,
  secure: boolean
) {
  reply.setCookie(SESSION_COOKIE_NAME, sessionId, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure,
    signed: true,
    maxAge: ttlHours * 3600,
  });
}

export async function registerAuthRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: AppConfig
) {
  const { requireAuth } = createAuthGuards(pool);

  // التحقق مما إذا كانت المنظومة بحاجة لإعداد أول مدير
  app.get('/api/v1/auth/setup-status', async () => {
    const { rows } = await pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM users WHERE role = 'admin'`
    );
    const adminCount = Number(rows[0]?.count ?? 0);
    return { needsSetup: adminCount === 0 };
  });

  // إنشاء حساب المدير الأول (يعمل مرة واحدة فقط عند عدم وجود أي مدير)
  app.post<{
    Body: { username?: string; fullName?: string; password?: string };
  }>('/api/v1/auth/setup', async (request, reply) => {
    const { rows: adminRows } = await pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM users WHERE role = 'admin'`
    );
    if (Number(adminRows[0]?.count ?? 0) > 0) {
      return reply.code(403).send({
        error: 'تم إعداد حساب المدير مسبقاً. لا يمكن استخدام صفحة التسجيل الأولي.',
      });
    }

    const username = (request.body?.username ?? '').trim();
    const fullName = (request.body?.fullName ?? '').trim();
    const password = request.body?.password ?? '';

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
    const { rows } = await pool.query<{
      id: number;
      username: string;
      full_name: string;
      role: 'admin';
      permissions: string[];
    }>(
      `INSERT INTO users (username, full_name, password_hash, role, permissions)
       VALUES ($1, $2, $3, 'admin', '[]'::jsonb)
       RETURNING id, username, full_name, role, permissions`,
      [username, fullName, passwordHash]
    );

    const user = rows[0];
    if (!user) {
      return reply.code(500).send({ error: 'فشل إنشاء حساب المدير' });
    }
    const sessionId = crypto.randomUUID();
    await pool.query(
      `INSERT INTO sessions (id, user_id, expires_at)
       VALUES ($1, $2, NOW() + ($3 || ' hours')::interval)`,
      [sessionId, user.id, String(config.sessionTtlHours)]
    );

    setSessionCookie(reply, sessionId, config.sessionTtlHours, resolveCookieSecure(request, config));

    await recordAudit(pool, {
      userId: user.id,
      username: user.username,
      action: 'FIRST_ADMIN_SETUP',
      entityType: 'user',
      entityId: String(user.id),
      ipAddress: request.ip,
    });

    return reply.code(201).send({
      user: {
        id: user.id,
        username: user.username,
        fullName: user.full_name,
        role: user.role,
        permissions: user.permissions,
      },
    });
  });

  app.post<{
    Body: { username?: string; password?: string };
  }>('/api/v1/auth/login', async (request, reply) => {
    const username = (request.body?.username ?? '').trim();
    const password = request.body?.password ?? '';

    if (!username || !password) {
      return reply.code(400).send({ error: 'يرجى إدخال اسم المستخدم وكلمة المرور' });
    }

    const { rows } = await pool.query<{
      id: number;
      username: string;
      full_name: string;
      password_hash: string;
      role: 'admin' | 'user';
      permissions: string[];
      is_active: boolean;
    }>(
      `SELECT id, username, full_name, password_hash, role, permissions, is_active
       FROM users WHERE username = $1`,
      [username]
    );

    const user = rows[0];
    if (!user || !(await argon2.verify(user.password_hash, password))) {
      return reply.code(401).send({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
    }

    if (!user.is_active) {
      return reply.code(403).send({ error: 'تم تعطيل هذا الحساب' });
    }

    const sessionId = crypto.randomUUID();
    await pool.query(
      `INSERT INTO sessions (id, user_id, expires_at)
       VALUES ($1, $2, NOW() + ($3 || ' hours')::interval)`,
      [sessionId, user.id, String(config.sessionTtlHours)]
    );

    setSessionCookie(reply, sessionId, config.sessionTtlHours, resolveCookieSecure(request, config));

    await recordAudit(pool, {
      userId: user.id,
      username: user.username,
      action: 'LOGIN',
      entityType: 'session',
      ipAddress: request.ip,
    });

    return {
      user: {
        id: user.id,
        username: user.username,
        fullName: user.full_name,
        role: user.role,
        permissions: Array.isArray(user.permissions) ? user.permissions : [],
      },
    };
  });

  app.post('/api/v1/auth/logout', async (request, reply) => {
    const rawCookie = request.cookies?.[SESSION_COOKIE_NAME];
    if (rawCookie) {
      const unsigned = request.unsignCookie(rawCookie);
      if (unsigned.valid && unsigned.value) {
        await pool.query('DELETE FROM sessions WHERE id = $1', [unsigned.value]);
      }
    }
    reply.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    return { ok: true };
  });

  app.get('/api/v1/auth/me', { preHandler: requireAuth }, async (request) => {
    return { user: request.authUser };
  });

  app.post<{
    Body: { currentPassword?: string; newPassword?: string };
  }>('/api/v1/auth/change-password', { preHandler: requireAuth }, async (request, reply) => {
    const currentPassword = request.body?.currentPassword ?? '';
    const newPassword = request.body?.newPassword ?? '';

    if (!currentPassword || newPassword.length < 8) {
      return reply.code(400).send({ error: 'كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل' });
    }

    const { rows } = await pool.query<{ password_hash: string }>(
      `SELECT password_hash FROM users WHERE id = $1`,
      [request.authUser!.id]
    );
    const user = rows[0];
    if (!user || !(await argon2.verify(user.password_hash, currentPassword))) {
      return reply.code(401).send({ error: 'كلمة المرور الحالية غير صحيحة' });
    }

    const newHash = await argon2.hash(newPassword);
    await pool.query(`UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2`, [
      newHash,
      request.authUser!.id,
    ]);

    await recordAudit(pool, {
      userId: request.authUser!.id,
      username: request.authUser!.username,
      action: 'CHANGE_PASSWORD',
      entityType: 'user',
      entityId: String(request.authUser!.id),
      ipAddress: request.ip,
    });

    return { ok: true };
  });
}
