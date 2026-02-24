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

  // Auth — requerido, string (se splitea por coma en runtime)
  VALID_API_KEYS: Joi.string().required(),

  // Encryption — requerido, al menos 32 caracteres
  ENCRYPTION_KEY: Joi.string().min(32).required(),

  // Application — opcionales con default
  PORT: Joi.string().default('3000'),
  NODE_ENV: Joi.string().default('development'),
});
