import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';

export interface AuthUser {
  id: number;
  username: string;
  fullName: string;
  role: 'admin' | 'user';
  permissions: string[];
}

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: AuthUser;
  }
}

export const SESSION_COOKIE_NAME = 'hlc_dividers_session';

export function createAuthGuards(pool: Pool) {
  async function requireAuth(request: FastifyRequest, reply: FastifyReply) {
    const rawCookie = request.cookies?.[SESSION_COOKIE_NAME];
    if (!rawCookie) {
      return reply.code(401).send({ error: 'غير مصرح: يرجى تسجيل الدخول' });
    }

    const unsigned = request.unsignCookie(rawCookie);
    if (!unsigned.valid || !unsigned.value) {
      return reply.code(401).send({ error: 'جلسة غير صالحة' });
    }

    const { rows } = await pool.query<{
      id: number;
      username: string;
      full_name: string;
      role: 'admin' | 'user';
      permissions: string[];
      is_active: boolean;
    }>(
      `SELECT u.id, u.username, u.full_name, u.role, u.permissions, u.is_active
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.id = $1 AND s.expires_at > NOW()`,
      [unsigned.value]
    );

    const user = rows[0];
    if (!user || !user.is_active) {
      return reply.code(401).send({ error: 'انتهت الجلسة أو تم تعطيل الحساب' });
    }

    request.authUser = {
      id: user.id,
      username: user.username,
      fullName: user.full_name,
      role: user.role,
      permissions: Array.isArray(user.permissions) ? user.permissions : [],
    };
  }

  async function requireAdmin(request: FastifyRequest, reply: FastifyReply) {
    await requireAuth(request, reply);
    if (reply.sent) return;

    if (request.authUser?.role !== 'admin') {
      return reply.code(403).send({ error: 'ممنوع: تتطلب هذه العملية صلاحية مدير' });
    }
  }

  return { requireAuth, requireAdmin };
}
