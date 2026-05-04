import * as Joi from 'joi';

export const envValidationSchema = Joi.object({
  // Database — requeridos, ya sea por URL completa o por campos separados
  DATABASE_URL: Joi.string().uri({ scheme: ['postgres', 'postgresql'] }),
  DATABASE_HOST: Joi.when('DATABASE_URL', {
    is: Joi.exist(),
    then: Joi.optional(),
    otherwise: Joi.required(),
  }),
  DATABASE_PORT: Joi.when('DATABASE_URL', {
    is: Joi.exist(),
    then: Joi.optional(),
    otherwise: Joi.string().required(),
  }),
  DATABASE_NAME: Joi.when('DATABASE_URL', {
    is: Joi.exist(),
    then: Joi.optional(),
    otherwise: Joi.required(),
  }),
  DATABASE_USER: Joi.when('DATABASE_URL', {
    is: Joi.exist(),
    then: Joi.optional(),
    otherwise: Joi.required(),
  }),
  DATABASE_PASSWORD: Joi.when('DATABASE_URL', {
    is: Joi.exist(),
    then: Joi.optional(),
    otherwise: Joi.required(),
  }),

  // Redis — requeridos
  REDIS_HOST: Joi.string().required(),
  REDIS_PORT: Joi.string().required(),
  REDIS_PASSWORD: Joi.string().allow('').optional(),

  // Solo quien envíe este secreto en X-Token-Issuer-Key puede pedir un token por proyecto (rifaexpress-backend, seltly-backend, etc.)
  TOKEN_ISSUER_SECRET: Joi.string().min(32).required(),

  // Application — opcionales con default
  PORT: Joi.string().default('3000'),
  NODE_ENV: Joi.string().default('development'),
  BASE_URL: Joi.string().uri().optional(),
  CORS_ORIGIN: Joi.string().optional(),
  WS_CORS_ORIGIN: Joi.string().optional(),
  TRUST_PROXY: Joi.boolean()
    .truthy('1', 'true', 'yes', 'on')
    .falsy('0', 'false', 'no', 'off')
    .optional(),
});
