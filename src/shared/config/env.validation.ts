import * as Joi from 'joi';

export const envValidationSchema = Joi.object({
  // Database — requeridos
  DATABASE_HOST: Joi.string().required(),
  DATABASE_PORT: Joi.string().required(),
  DATABASE_NAME: Joi.string().required(),
  DATABASE_USER: Joi.string().required(),
  DATABASE_PASSWORD: Joi.string().required(),

  // Redis — requeridos
  REDIS_HOST: Joi.string().required(),
  REDIS_PORT: Joi.string().required(),

  // Auth — JWT: el servicio genera el token en POST /auth (ruta protegida con TOKEN_ISSUER_SECRET) y verifica en cada request
  JWT_SECRET: Joi.string().min(32).required(),
  // Solo quien envíe este secreto en X-Token-Issuer-Key puede pedir un token por proyecto (rifaexpress-backend, seltly-backend, etc.)
  TOKEN_ISSUER_SECRET: Joi.string().min(32).required(),

  // Encryption — requerido, al menos 32 caracteres
  ENCRYPTION_KEY: Joi.string().min(32).required(),

  // Application — opcionales con default
  PORT: Joi.string().default('3000'),
  NODE_ENV: Joi.string().default('development'),
});
