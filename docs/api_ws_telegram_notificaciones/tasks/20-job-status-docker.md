# Tarea 20: Job Status & Docker Production

> **Fase:** 5 — Anti-Ban & Production
> **Depende de:** Tareas 12, 13
> **Proyecto:** `whatsapp-notification-api/`

## Objetivo

(1) Crear el endpoint para consultar el estado de un job, y (2) configurar Docker para producción con multi-stage build y healthchecks.

## Archivos a Crear

| Archivo         | Propósito                         |
| --------------- | --------------------------------- |
| `Dockerfile`    | Build multi-stage para producción |
| `.dockerignore` | Exclusiones para el build         |

## Archivos a Modificar

| Archivo                                         | Cambio                                     |
| ----------------------------------------------- | ------------------------------------------ |
| `src/notifications/notifications.controller.ts` | Agregar `GET /notifications/:jobId/status` |
| `docker-compose.yml`                            | Agregar servicio `app` con healthcheck     |

## Instrucciones

### 1. Endpoint `GET /notifications/:jobId/status`

```typescript
@Get(':jobId/status')
async getJobStatus(@Param('jobId', ParseUUIDPipe) jobId: string) {
  const job = await this.notificationsService.getJobStatus(jobId);
  if (!job) throw new NotFoundException(`Job ${jobId} not found`);
  return {
    jobId: job.id,
    status: job.status,
    channelType: job.channelType,
    recipient: job.recipient,
    queuedAt: job.queuedAt,
    deliveredAt: job.deliveredAt,
    expiresAt: job.expiresAt,
    error: job.error,
  };
}
```

En el service:

```typescript
async getJobStatus(jobId: string): Promise<NotificationJob | null> {
  return this.notificationJobRepo.findOne({ where: { id: jobId } });
}
```

### 2. Dockerfile multi-stage

```dockerfile
# Build stage
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# Production stage
FROM node:20-alpine AS production
WORKDIR /app
ENV NODE_ENV=production

COPY package*.json ./
RUN npm ci --only=production && npm cache clean --force

COPY --from=builder /app/dist ./dist

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:3000/health || exit 1

CMD ["node", "dist/main"]
```

### 3. `.dockerignore`

```
node_modules
dist
.git
.env
*.md
.vscode
```

### 4. Actualizar `docker-compose.yml`

Agregar el servicio de la app:

```yaml
services:
  app:
    build: .
    ports: ["3000:3000"]
    env_file: .env
    depends_on:
      db: { condition: service_healthy }
      redis: { condition: service_started }
    healthcheck:
      test: ["CMD", "wget", "--spider", "http://localhost:3000/health"]
      interval: 30s
      timeout: 5s
      retries: 3

  db:
    image: postgres:16-alpine
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
      interval: 10s
      timeout: 5s
      retries: 5
    # ... (resto igual)

  redis:
    image: redis:7-alpine
    # ... (resto igual)
```

## Criterios de Aceptación

- [ ] `GET /notifications/:jobId/status` retorna el estado del job
- [ ] Job inexistente → `404`
- [ ] `docker build .` compila en ~30s (multi-stage)
- [ ] `docker compose up` levanta app + db + redis correctamente
- [ ] Healthcheck de Docker reporta el contenedor como healthy
- [ ] La imagen de producción NO contiene devDependencies ni archivos innecesarios
