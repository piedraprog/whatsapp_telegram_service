# Guía de Despliegue en Dokploy

Esta guía deja el servicio listo para correr en Dokploy usando el `Dockerfile` del proyecto, sin depender de `docker-compose.prod.yml`.

## 1. Tipo de despliegue

Crea un servicio nuevo en Dokploy apuntando a este repositorio y usa:

- Build Type: `Dockerfile`
- Dockerfile: `./Dockerfile`
- Internal Port: `3000`

No hace falta mapear puertos manualmente si Dokploy va a exponer el dominio.

## 2. Variables de entorno

Configura estas variables en Dokploy:

```env
NODE_ENV=production
PORT=3000
BASE_URL=https://wsnotification.tu-dominio.com
TRUST_PROXY=true

CORS_ORIGIN=https://admin.rifaexpress.com,https://rifaexpress.com
WS_CORS_ORIGIN=https://admin.rifaexpress.com,https://rifaexpress.com

DATABASE_URL=postgresql://usuario:password@postgres:5432/whatsapp_notifications

REDIS_HOST=redis
REDIS_PORT=6379
REDIS_PASSWORD=tu_password_de_redis

TOKEN_ISSUER_SECRET=un_secreto_muy_largo_de_al_menos_32_caracteres
```

Si no quieres usar `DATABASE_URL`, puedes usar `DATABASE_HOST`, `DATABASE_PORT`, `DATABASE_NAME`, `DATABASE_USER` y `DATABASE_PASSWORD`.

## 3. Healthcheck

El contenedor ya expone healthcheck interno sobre:

```text
GET /health
```

Si Dokploy te pide una ruta de healthcheck, usa:

```text
/health
```

## 4. WebSocket

El servicio usa Socket.IO con:

- Namespace: `/ws`
- Path real del handshake: `/socket.io`

Ejemplo de cliente:

```ts
import { io } from 'socket.io-client';

const socket = io('https://wsnotification.tu-dominio.com/ws', {
  path: '/socket.io',
  auth: {
    token: '<JWT>',
  },
});

socket.emit('subscribe', { channelId: '<CHANNEL_ID>' });
```

Si Dokploy tiene una opción explícita de WebSocket/Upgrade headers, déjala habilitada.

## 5. Notas operativas

- `TRUST_PROXY=true` es importante para que NestJS se comporte bien detrás del proxy reverso.
- `CORS_ORIGIN` y `WS_CORS_ORIGIN` aceptan varios dominios separados por comas.
- Si `WS_CORS_ORIGIN` no se define, el servicio reutiliza `CORS_ORIGIN`.
- Este servicio no depende de volumen local para sesiones de WhatsApp; el estado se persiste en PostgreSQL.
