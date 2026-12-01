export interface AppConfig {
  nodeEnv: string;
  port: number;
  host: string;
  databaseUrl: string;
  cookieSecret: string;
  sessionTtlHours: number;
}

export function loadConfig(): AppConfig {
  const databaseUrl =
    process.env.DATABASE_URL ??
    'postgresql://hlc:dev_password@localhost:5432/hlc_dividers';

  return {
    nodeEnv: process.env.NODE_ENV ?? 'development',
    port: Number(process.env.PORT ?? 3000),
    host: process.env.HOST ?? '0.0.0.0',
    databaseUrl,
    cookieSecret: process.env.COOKIE_SECRET ?? 'dev_cookie_secret_change_in_prod',
    sessionTtlHours: Math.max(1, Number(process.env.SESSION_TTL_HOURS ?? 24)),
  };
}
