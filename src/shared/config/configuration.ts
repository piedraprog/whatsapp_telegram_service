export interface DatabaseConfig {
  url?: string;
  host: string;
  port: number;
  name: string;
  user: string;
  password: string;
}

export interface RedisConfig {
  host: string;
  port: number;
  password?: string;
}

export interface AuthConfig {
  // jwtSecret: string;
  /** Secreto que debe enviar quien pida un token (POST /auth). Solo quien conozca este valor puede generar tokens por proyecto. */
  tokenIssuerSecret: string;
}

export interface AppConfig {
  port: number;
  baseUrl: string;
  corsOrigins: string[];
  wsCorsOrigins: string[];
  trustProxy: boolean;
  database: DatabaseConfig;
  redis: RedisConfig;
  auth: AuthConfig;
}

function parseOrigins(value: string | undefined): string[] {
  if (!value) return ['*'];

  const origins = value
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return origins.length === 0 || origins.includes('*') ? ['*'] : origins;
}

function parseBoolean(value: string | undefined, defaultValue = false): boolean {
  if (!value) return defaultValue;
  return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
}

export default (): AppConfig => ({
  port: parseInt(process.env.PORT ?? '3000', 10) || 3000,
  baseUrl: process.env.BASE_URL ?? 'http://localhost:3000',
  corsOrigins: parseOrigins(process.env.CORS_ORIGIN),
  wsCorsOrigins: parseOrigins(process.env.WS_CORS_ORIGIN ?? process.env.CORS_ORIGIN),
  trustProxy: parseBoolean(process.env.TRUST_PROXY),
  database: {
    url: process.env.DATABASE_URL ?? undefined,
    host: process.env.DATABASE_HOST ?? '',
    port: parseInt(process.env.DATABASE_PORT ?? '5432', 10),
    name: process.env.DATABASE_NAME ?? '',
    user: process.env.DATABASE_USER ?? '',
    password: process.env.DATABASE_PASSWORD ?? '',
  },
  redis: {
    host: process.env.REDIS_HOST ?? '',
    port: parseInt(process.env.REDIS_PORT ?? '6379', 10),
    password: process.env.REDIS_PASSWORD ?? undefined,
  },
  auth: {
    tokenIssuerSecret: process.env.TOKEN_ISSUER_SECRET ?? '',
  },
});
