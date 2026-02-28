# Tarea 05: Auth (POST /auth + JWT Guard)

> **Fase:** 1 — Foundation
> **Depende de:** Tarea 02
> **Proyecto:** `whatsapp-notification-api/`

## Objetivo

- **POST /auth:** el servicio **genera** un JWT (body `{ projectName }`) y lo devuelve. El backend lo guarda en su env y lo envía en cada petición. El servicio **no almacena** el token ni mantiene lista de keys.
- **Guard:** verifica `Authorization: Bearer <token>` con `JWT_SECRET`. Todos los endpoints (excepto `@Public()`) requieren Bearer válido.

## Archivos a Crear

| Archivo                     | Propósito                                           |
| --------------------------- | --------------------------------------------------- |
| `src/auth/auth.controller.ts` | POST /auth: genera JWT (no lo almacena)          |
| `src/auth/api-key.guard.ts` | Guard que verifica Bearer JWT (JwtService)          |
| `src/auth/public.decorator.ts` | Decorator `@Public()` para rutas sin auth       |
| `src/auth/auth.module.ts`   | Módulo con JwtModule, AuthController y guard        |
| `src/auth/dto/auth-token.dto.ts` | DTO body para POST /auth (projectName)        |

## Archivos a Modificar

| Archivo             | Cambio                                                |
| ------------------- | ----------------------------------------------------- |
| `src/app.module.ts` | Registrar el guard como guard global con exclusiones  |
| `src/config/*`      | `JWT_SECRET` requerido (firmar en /auth y verificar)  |

## Instrucciones

### 1. Guard (solo verificación JWT)

- Si la ruta tiene `@Public()` → permitir sin token.
- Si no: leer `Authorization: Bearer <token>`, verificar con `JwtService.verify(token, { algorithms: ['HS384'] })`.
- Opcional: adjuntar el payload al request (`request.jwtPayload`) para que controllers puedan leer `projectName`/`sub` (y derivar `companyId` si se acuerda en contrato).
- Errores: sin header → `401 Bearer token required`; token inválido/expirado → `401 Invalid or expired token`.

### 2. Decorator `@Public()`

```typescript
// src/auth/public.decorator.ts
export const PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(PUBLIC_KEY, true);
```

### 3. Configuración

- En `env.validation.ts`: `JWT_SECRET` requerido (min 32 caracteres).
- En `configuration.ts`: `auth: { jwtSecret }`. No se usa lista de API keys.

### 4. Marcar `/health` como público

En `health.controller.ts`: agregar `@Public()` al método `check()`.

## Imports Necesarios

- `ConfigService` de `@nestjs/config`
- `Reflector` de `@nestjs/core` — para leer `@Public()`
- `JwtService` de `@nestjs/jwt` — solo para `verify()` (el servicio no firma/emite tokens)

## Criterios de Aceptación

- [ ] POST /auth con `{ projectName }` → devuelve JWT en `data`; el servicio no almacena el token
- [ ] Request sin Bearer token → `401` con mensaje tipo `Bearer token required`
- [ ] Request con token inválido o expirado → `401` con mensaje tipo `Invalid or expired token`
- [ ] Request con JWT válido (el devuelto por POST /auth) → pasa al controller; payload en `request.jwtPayload`
- [ ] `GET /health` funciona sin token (decorator `@Public()`)
