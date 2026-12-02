import assert from 'node:assert/strict';
import test from 'node:test';
import type { Pool } from 'pg';
import { buildApp } from '../src/app.js';
import type { AppConfig } from '../src/config.js';

const testConfig: AppConfig = {
  nodeEnv: 'test',
  port: 3000,
  host: '127.0.0.1',
  databaseUrl: 'postgresql://test:test@localhost:5432/test',
  cookieSecret: 'test_cookie_secret_1234567890123456',
  cookieSecure: false,
  sessionTtlHours: 24,
};

function createMockPool(adminCount: number): Pool {
  return {
    async query(sql: string) {
      if (sql.includes("role = 'admin'")) {
        return { rows: [{ count: String(adminCount) }], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO users')) {
        return {
          rows: [
            {
              id: 1,
              username: 'admin',
              full_name: 'مدير النظام',
              role: 'admin',
              permissions: [],
            },
          ],
          rowCount: 1,
        };
      }
      return { rows: [], rowCount: 0 };
    },
  } as unknown as Pool;
}

test('GET /api/v1/health returns ok', async () => {
  const app = await buildApp(createMockPool(0), testConfig);
  const res = await app.inject({ method: 'GET', url: '/api/v1/health' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), { status: 'ok', service: 'hlc-dividers' });
  await app.close();
});

test('GET /api/v1/auth/setup-status returns needsSetup: true when no admin exists', async () => {
  const app = await buildApp(createMockPool(0), testConfig);
  const res = await app.inject({ method: 'GET', url: '/api/v1/auth/setup-status' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), { needsSetup: true });
  await app.close();
});

test('GET /api/v1/auth/setup-status returns needsSetup: false when admin exists', async () => {
  const app = await buildApp(createMockPool(1), testConfig);
  const res = await app.inject({ method: 'GET', url: '/api/v1/auth/setup-status' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), { needsSetup: false });
  await app.close();
});

test('POST /api/v1/auth/setup creates first admin and sets cookie', async () => {
  const app = await buildApp(createMockPool(0), testConfig);
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/setup',
    payload: {
      username: 'admin',
      fullName: 'مدير النظام',
      password: 'StrongPassword123!',
    },
  });
  assert.equal(res.statusCode, 201);
  const body = res.json();
  assert.equal(body.user.username, 'admin');
  assert.equal(body.user.role, 'admin');
  assert.ok(res.headers['set-cookie']);
  await app.close();
});

test('POST /api/v1/auth/setup returns 403 when admin already exists', async () => {
  const app = await buildApp(createMockPool(1), testConfig);
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/setup',
    payload: {
      username: 'admin2',
      fullName: 'مدير ثاني',
      password: 'StrongPassword123!',
    },
  });
  assert.equal(res.statusCode, 403);
  await app.close();
});

test('GET /api/v1/users requires authentication', async () => {
  const app = await buildApp(createMockPool(1), testConfig);
  const res = await app.inject({ method: 'GET', url: '/api/v1/users' });
  assert.equal(res.statusCode, 401);
  await app.close();
});
