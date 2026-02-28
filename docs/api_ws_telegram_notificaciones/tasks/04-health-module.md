# Tarea 04: Health Module

> **Fase:** 1 — Foundation
> **Depende de:** Tarea 01
> **Proyecto:** `whatsapp-notification-api/`

## Objetivo

Crear el endpoint `GET /health` para validar que el servicio está activo. Usado por Docker healthcheck y monitoreo.

## Archivos a Crear

| Archivo                           | Propósito                    |
| --------------------------------- | ---------------------------- |
| `src/health/health.controller.ts` | Controller con `GET /health` |
| `src/health/health.module.ts`     | Módulo del health check      |

## Archivos a Modificar

| Archivo             | Cambio                  |
| ------------------- | ----------------------- |
| `src/app.module.ts` | Importar `HealthModule` |

## Instrucciones

### Controller

```typescript
@Controller("health")
export class HealthController {
  @Get()
  check() {
    return { status: "ok", timestamp: new Date().toISOString() };
  }
}
```

**No requiere guard de API key** — el health check debe ser accesible sin autenticación para Docker y balanceadores.

## Criterios de Aceptación

- [ ] `GET /health` retorna `{ status: 'ok', timestamp: '...' }` con status 200
- [ ] No requiere header `X-API-Key`
