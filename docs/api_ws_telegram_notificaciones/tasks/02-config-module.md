# Tarea 02: Config Module

> **Fase:** 1 — Foundation
> **Depende de:** Tarea 01
> **Proyecto:** `whatsapp-notification-api/`

## Objetivo

Crear el módulo de configuración centralizada con validación de variables de entorno usando Joi.

## Archivos a Crear

| Archivo                        | Propósito                       |
| ------------------------------ | ------------------------------- |
| `src/config/configuration.ts`  | Factory de configuración tipada |
| `src/config/env.validation.ts` | Schema Joi para validar `.env`  |

## Archivos a Modificar

| Archivo             | Cambio                                              |
| ------------------- | --------------------------------------------------- |
| `src/app.module.ts` | Importar `ConfigModule.forRoot()` con la validación |

## Instrucciones

### 1. Crear `src/config/env.validation.ts`

Schema Joi que valide:

- `DATABASE_HOST`, `DATABASE_PORT`, `DATABASE_NAME`, `DATABASE_USER`, `DATABASE_PASSWORD` — requeridos
- `REDIS_HOST`, `REDIS_PORT` — requeridos
- `VALID_API_KEYS` — requerido, string (se splitea por coma en runtime)
- `ENCRYPTION_KEY` — requerido, string de al menos 32 caracteres
- `PORT` — opcional, default 3000
- `NODE_ENV` — opcional, default 'development'

### 2. Crear `src/config/configuration.ts`

Factory function que retorna un objeto tipado:

```typescript
export default () => ({
  port: parseInt(process.env.PORT, 10) || 3000,
  database: {
    host: process.env.DATABASE_HOST,
    port: parseInt(process.env.DATABASE_PORT, 10),
    name: process.env.DATABASE_NAME,
    user: process.env.DATABASE_USER,
    password: process.env.DATABASE_PASSWORD,
  },
  redis: {
    host: process.env.REDIS_HOST,
    port: parseInt(process.env.REDIS_PORT, 10),
  },
  auth: {
    validApiKeys: process.env.VALID_API_KEYS.split(",").map((k) => k.trim()),
  },
  encryption: {
    key: process.env.ENCRYPTION_KEY,
  },
});
```

### 3. Registrar en `app.module.ts`

```typescript
ConfigModule.forRoot({
  isGlobal: true,
  load: [configuration],
  validationSchema: envValidationSchema,
});
```

## Criterios de Aceptación

- [ ] Si falta una variable requerida en `.env`, la app falla al arrancar con mensaje claro
- [ ] `ConfigService.get('database.host')` retorna el valor correcto
- [ ] `ConfigService.get('auth.validApiKeys')` retorna un array de strings
