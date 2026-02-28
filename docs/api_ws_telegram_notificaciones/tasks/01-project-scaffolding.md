# Tarea 01: Project Scaffolding

> **Fase:** 1 — Foundation
> **Depende de:** Ninguna (primera tarea)
> **Proyecto:** `whatsapp-notification-api/` ← ya existe, NO crear desde cero

## Estado actual del proyecto

El proyecto NestJS ya está inicializado en `whatsapp-notification-api/`. Tiene:

| Lo que ya existe | Versión / detalle |
|-----------------|-------------------|
| NestJS | v11 |
| TypeORM + pg | ✅ |
| `@whiskeysockets/baileys` | v6.7.18 |
| `class-validator` + `class-transformer` | ✅ |
| `docker-compose.yml` | PostgreSQL + pgAdmin (sin Redis) |
| `env.example` | Parcial (le faltan variables) |
| `bun.lock` | **Usa Bun, NO npm** |

## Objetivo de esta tarea

Instalar las dependencias faltantes y actualizar los archivos de configuración base para que el proyecto quede listo para todas las fases.

## Dependencias a instalar

```bash
# En la raíz de whatsapp-notification-api/

# Config y validación
bun add @nestjs/config joi

# Colas
bun add @nestjs/bullmq bullmq ioredis

# WebSocket
bun add @nestjs/websockets @nestjs/platform-socket.io socket.io

# Scheduler (para crons de warm-up y heartbeat)
bun add @nestjs/schedule

# EventEmitter (para desacoplar servicios sin circular deps)
bun add @nestjs/event-emitter

# Phone validation
bun add libphonenumber-js

# Redis cliente alternativo (si ioredis no es suficiente)
# Ya incluido en bullmq

# Tipos de dev
bun add -d @types/socket.io
```

**Nota:** `crypto` es built-in de Node.js, no necesita instalación.

## Archivos a actualizar

### 1. `docker-compose.yml` — Agregar Redis

El compose actual tiene PostgreSQL + pgAdmin. Agregar el servicio Redis:

```yaml
  redis:
    image: redis:7-alpine
    container_name: whatsapp-notification-redis
    restart: "no"
    ports:
      - "6379:6379"
    volumes:
      - redis_data:/data
    command: redis-server --appendonly yes
    networks:
      - whatsapp-network
```

Agregar al bloque `volumes`:
```yaml
  redis_data:
    driver: local
```

### 2. `env.example` — Completar variables faltantes

El archivo actual tiene solo variables de DB y WhatsApp legacy. Agregar:

```env
# Redis
REDIS_HOST=localhost
REDIS_PORT=6379

# Auth — JWT: secret compartido; los backends generan su Bearer token (este servicio solo verifica)
# Generar con: openssl rand -hex 32
JWT_SECRET=your-32-byte-hex-secret-here

# Encryption — clave de 32 bytes en hex para cifrar bot_token de Telegram
# Generar con: openssl rand -hex 32
ENCRYPTION_KEY=your-32-byte-hex-key-here
```

### 3. `src/main.ts` — Verificar configuración

Confirmar que `main.ts` tiene:
- `ValidationPipe` global con `{ whitelist: true, transform: true }`
- Puerto desde `process.env.PORT || 3000`

Si no los tiene, agregarlos.

## Criterios de Aceptación

- [ ] `bun run build` compila sin errores después de instalar dependencias
- [ ] `docker compose up -d` levanta PostgreSQL, pgAdmin **y Redis**
- [ ] `bun run start:dev` arranca sin errores
- [ ] `env.example` tiene todas las variables: DB, WhatsApp legacy, Redis, `JWT_SECRET`, `ENCRYPTION_KEY`
- [ ] **No usar `npm` en ningún comando** — este proyecto usa `bun`
