export interface DatabaseConfig {
  host: string;
  port: number;
  name: string;
  user: string;
  password: string;
}

export interface RedisConfig {
  host: string;
  port: number;
}

export interface AuthConfig {
  jwtSecret: string;
  /** Secreto que debe enviar quien pida un token (POST /auth). Solo quien conozca este valor puede generar tokens por proyecto. */
  tokenIssuerSecret: string;
}

export interface EncryptionConfig {
  key: string;
}

export interface AppConfig {
  port: number;
  baseUrl: string;
  database: DatabaseConfig;
  redis: RedisConfig;
  auth: AuthConfig;
  encryption: EncryptionConfig;
}

export default (): AppConfig => ({
  port: parseInt(process.env.PORT ?? '3000', 10) || 3000,
  baseUrl: process.env.BASE_URL ?? 'http://localhost:3000',
  database: {
    host: process.env.DATABASE_HOST ?? '',
    port: parseInt(process.env.DATABASE_PORT ?? '5432', 10),
    name: process.env.DATABASE_NAME ?? '',
    user: process.env.DATABASE_USER ?? '',
    password: process.env.DATABASE_PASSWORD ?? '',
  },
  redis: {
    host: process.env.REDIS_HOST ?? '',
    port: parseInt(process.env.REDIS_PORT ?? '6379', 10),
  },
  auth: {
    jwtSecret: process.env.JWT_SECRET ?? '',
    tokenIssuerSecret: process.env.TOKEN_ISSUER_SECRET ?? '',
  },
  encryption: {
    key: process.env.ENCRYPTION_KEY ?? '',
  },
});
