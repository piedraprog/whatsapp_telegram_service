# WhatsApp Notification API

Servicio independiente que expone una API REST y WebSocket para enviar notificaciones masivas por WhatsApp mediante el uso de colas de procesamiento (BullMQ). Diseñado para integración multitenant y alta disponibilidad.

## Descripción del Servicio

El sistema permite vincular múltiples cuentas de WhatsApp (canales) y enviar mensajes de forma asíncrona. Utiliza Baileys como motor de conexión y PostgreSQL para la persistencia del estado de autenticación y metadatos de los mensajes.

### Componentes Core
- **NestJS**: Framework principal.
- **Bun**: Runtime de ejecución y gestor de paquetes.
- **PostgreSQL**: Almacenamiento de canales, sesiones y logs.
- **Redis**: Gestión de colas de mensajes con BullMQ.
- **Baileys**: Librería para la comunicación con el protocolo de WhatsApp.

---

## Escenarios de Despliegue

### 1. Instalación de Desarrollo (Clean Install)
Ideal para entornos locales donde se requiere levantar todas las dependencias desde cero. Utiliza el archivo `docker-compose.yml` estándar.

```bash
# Clonar y acceder
git clone <repository-url>
cd whatsapp-notification-api

# Configurar entorno
cp .env.example .env

# Levantar servicios (App, Postgres, Redis, pgAdmin)
docker compose up -d --build
```
El servicio estará disponible en `http://localhost:3000`.

### 2. Despliegue en VPS (Producción con Servicios Compartidos)
Diseñado para servidores que ya tienen instancias de PostgreSQL y Redis en ejecución. Utiliza una red compartida de Docker (shared_network) y una imagen optimizada.

```bash
# Asegurar que la red compartida existe
docker network create shared_network || true

# Configurar .env con las credenciales de los servicios externos
# Ver VPS_DEPLOYMENT_GUIDE.md para detalles de red

# Desplegar usando la configuración de producción
docker compose -f docker-compose.prod.yml up -d --build
```
El puerto expuesto por defecto en el host es el `3001`.

### 3. Despliegue en Dokploy
Pensado para desplegar el servicio directamente desde el `Dockerfile`, dejando que Dokploy gestione dominio, TLS y reverse proxy.

```bash
# Dokploy construye la imagen automáticamente desde el Dockerfile
# Solo necesitas configurar las variables de entorno del servicio
```

Variables recomendadas en Dokploy:

```env
NODE_ENV=production
PORT=3000
BASE_URL=https://tu-dominio-del-ws
TRUST_PROXY=true

# HTTP y WS
CORS_ORIGIN=https://admin.rifaexpress.com,https://rifaexpress.com
WS_CORS_ORIGIN=https://admin.rifaexpress.com,https://rifaexpress.com

# Base de datos
DATABASE_URL=postgresql://usuario:password@host:5432/whatsapp_notifications

# Redis
REDIS_HOST=redis
REDIS_PORT=6379
REDIS_PASSWORD=tu_password_de_redis

# Auth
TOKEN_ISSUER_SECRET=secreto_largo_de_al_menos_32_caracteres
```

Consulta [DOKPLOY_DEPLOYMENT_GUIDE.md](./DOKPLOY_DEPLOYMENT_GUIDE.md) para el flujo completo.

### 4. Despliegue en Homelab (CPU sin soporte AVX)
Específico para hardware antiguo o CPUs que no soportan instrucciones AVX/AVX2. Este despliegue evita el crasheo de Bun al omitir el paquete `msgpackr-extract` y aplicar parches manualmente.

```bash
# Desplegar usando la configuración específica para homelab
docker compose -f docker-compose.homelab.yml up -d --build
```

---

## Configuración (Variables de Entorno)

| Variable | Requerido | Descripción |
|----------|-----------|-------------|
| `DATABASE_URL` | Sí* | URL de conexión string para PostgreSQL. Recomendado en Dokploy. |
| `DATABASE_HOST` | Sí* | Host de PostgreSQL cuando no se usa `DATABASE_URL`. |
| `DATABASE_PORT` | Sí* | Puerto de PostgreSQL cuando no se usa `DATABASE_URL`. |
| `DATABASE_NAME` | Sí* | Nombre de la base de datos cuando no se usa `DATABASE_URL`. |
| `DATABASE_USER` | Sí* | Usuario de PostgreSQL cuando no se usa `DATABASE_URL`. |
| `DATABASE_PASSWORD` | Sí* | Password de PostgreSQL cuando no se usa `DATABASE_URL`. |
| `REDIS_HOST` | Sí | Host de la instancia de Redis. |
| `REDIS_PORT` | Sí | Puerto de la instancia de Redis. |
| `REDIS_PASSWORD` | No | Password de Redis si la instancia requiere autenticación. |
| `TOKEN_ISSUER_SECRET` | Sí | Secreto para emitir JWTs (mínimo 32 caracteres). |
| `PORT` | No | Puerto de escucha de la API (default: 3000). |
| `CORS_ORIGIN` | No | Lista separada por comas para CORS HTTP. Usa `*` para permitir cualquier origen. |
| `WS_CORS_ORIGIN` | No | Lista separada por comas para CORS de Socket.IO. Si no se define, hereda `CORS_ORIGIN`. |
| `TRUST_PROXY` | No | Activa `trust proxy` para correr detrás de Dokploy/Nginx/Traefik. |

`*` Debes usar `DATABASE_URL` o el bloque completo de `DATABASE_HOST`/`DATABASE_PORT`/`DATABASE_NAME`/`DATABASE_USER`/`DATABASE_PASSWORD`.

---

## Resumen de Endpoints Principales

| Método | Ruta | Descripción |
|--------|------|-------------|
| POST | `/auth` | Emite JWT para proyectos (requiere X-Token-Issuer-Key). |
| GET | `/health` | Estado del servicio. |
| POST | `/channels` | Crea un nuevo canal de WhatsApp (sesión). |
| GET | `/channels/:id/qr` | Obtiene el código QR para vinculación. |
| POST | `/notifications` | Encola un mensaje para envío. |
| GET | `/notifications/:jobId/status` | Consulta el estado de entrega de un mensaje. |

---

## WebSocket e Integración en Tiempo Real

El servicio utiliza Socket.IO en el namespace `/ws` y el path `/socket.io` para notificar eventos.

### Eventos del Servidor
- `channel.status`: Cambios en el estado de la conexión (CONNECTED, DISCONNECTED, QR_PENDING).
- `channel.qr_available`: Notifica que hay un nuevo QR listo para ser consultado via REST.
- `notification.delivered`: Confirmación de entrega del mensaje.
- `notification.failed`: Error en el proceso de envío.

### Suscripción
Para recibir eventos de un canal específico, el cliente debe:

```ts
const socket = io('https://tu-dominio/ws', {
  path: '/socket.io',
  auth: { token: 'JWT' },
});

socket.emit('subscribe', { channelId: 'UUID-DEL-CANAL' });
```

---

## Notas de Implementación (Baileys y Parches)

El servicio aplica automáticamente un parche a `@whiskeysockets/baileys` para forzar la identificación como plataforma "MacOS". Esto es crítico para evitar rechazos de conexión por parte de WhatsApp al usar navegadores WEB. 

En despliegues de Homelab (`--ignore-scripts`), el parche se aplica de forma explícita mediante `bun x patch-package`.
