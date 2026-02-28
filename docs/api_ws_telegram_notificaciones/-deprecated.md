> [!CAUTION]
> **⛔ DOCUMENTO DEPRECADO — NO USAR COMO REFERENCIA**
>
> Este PRD ha sido reemplazado por [PRD v3.0](./PRD-WhatsApp-Notification-Service-v3.md) y [Telegram Extension v1.0](./PRD-Telegram-Extension-v1.md).
> La arquitectura de workers dockerizados por canal definida aquí fue descartada en favor del modelo mono-proceso multi-sesión del v3.0.
> Fecha de deprecación: Febrero 2026.

# ~~PRD - Servicio de Notificaciones WhatsApp (Documento base único)~~ [DEPRECATED]

Documento de referencia único para el feature: despliegue, seguridad, integración, arquitectura y plan de desarrollo.

---

## 1. Resumen Ejecutivo

### Objetivo

Desarrollar un **servicio desplegable de forma independiente** que permita:

- Enviar logs/notificaciones por WhatsApp desde **backends** de otros productos (patrón Logger).
- Gestionar múltiples clientes (multi-tenant) con sesiones aisladas por número/canal.
- Escalar con workers dedicados por cliente y estrategias anti-baneo.

El servicio es **backend-to-backend**: solo los backends de los proyectos que lo consumen se conectan a él (con API key). El frontend de esos proyectos **nunca** se conecta directamente a este servicio.

### Alcance

- **Deploy independiente**: Dockerfile para la API y para la BD utilizada; desplegable en cualquier entorno (buenas prácticas Docker).
- **Acceso restringido**: API key por proyecto; sin API key no hay acceso. Solo backends autorizados consumen el servicio.
- **Integración sin delay**: El servicio expone WebSocket (QR, estado de sesión) y health/status; el backend del producto se conecta al servicio y retransmite al frontend, evitando que el frontend hable con el servicio y sin añadir latencia innecesaria en flujos críticos (QR, sesión desconectada).
- **Modelo SaaS/plan**: Uso limitado por plan (canales, mensajes, etc.) según el producto que integre el servicio.
- API REST (log, notificaciones, canales), Baileys, colas (BullMQ/Redis), persistencia de sesiones y reconexión automática.

---

## 2. Principios de Acceso y Seguridad

### 2.1 Solo backends, nunca frontend

- **El frontend de ningún producto se conecta a este servicio.**  
  Conexión permitida solo desde backends (ej. `rifaexpress_backend`) que actúan como clientes del servicio.
- **Objetivo**: Rigurosidad de seguridad, control de uso y evitar abusos (no exponer endpoints ni WebSockets a navegadores o apps cliente).

### 2.2 API Key por proyecto

- Siguiendo el **patrón del logger**: cada **proyecto** (producto/tenant) que decida usar el servicio obtiene una **API key**.
- Todas las llamadas REST y la conexión WebSocket al servicio deben enviar esta API key (header o mecanismo acordado).
- Sin API key válida, el servicio rechaza las peticiones.
- La API key identifica el proyecto y aplica los límites del plan asociado.

### 2.3 No “accesible así como así”

- El servicio no es una API pública abierta.
- Autenticación obligatoria por API key en todos los endpoints y en el canal WebSocket que usa el backend para recibir QR y estado de sesión.

---

## 3. Modelo de Integración (evitar delay)

El flujo es **Frontend ↔ Backend del producto ↔ Servicio de notificaciones**. Para no generar delay en acciones como “mostrar QR” o “avisar que la sesión se desconectó”:

### 3.1 Qué expone el servicio

- **WebSocket (autenticado con API key)**
  - Para que el **backend** del producto se conecte y reciba en tiempo real:
    - Eventos de **conexión (QR)** cuando el canal requiere escanear QR.
    - Eventos de **estado de sesión** (conectado, desconectado, requiere nuevo QR).
  - El servicio no expone este WS al frontend; solo al backend que presenta la API key.
- **Health / Status (REST o WS)**
  - Permite al backend saber si la sesión de un canal está activa o si acabó (requiere re-conectar con QR).
  - El backend puede usar esto para sincronizar estado sin depender solo del WS.

### 3.2 Flujo recomendado

1. **Backend** del producto tiene configurada la URL del servicio y la **API key** del proyecto.
2. **Backend** abre una conexión **WebSocket** al servicio (con API key) para el/los canal(es) que gestiona.
3. Cuando el servicio genera un **QR** o detecta **sesión desconectada**, lo envía por el WS al **backend**.
4. El **backend** retransmite al **frontend** (por su propio WS o API), de forma que el usuario ve el QR o el aviso de desconexión sin que el frontend hable con el servicio.
5. Para envío de notificaciones o logs, el **backend** llama a la **API REST** del servicio (con API key) y encola/envía; el frontend no llama al servicio.

Así, el servicio “entrega” la forma de conectarse (QR) y el health/estado de sesión; el **backend** es el puente hacia el frontend y no se introduce un hop extra frontend→servicio que añada latencia o exposición.

### 3.3 Resumen del flujo

- **QR / sesión**: Servicio → (WS) → Backend → (WS/API propio) → Frontend.
- **Envío de mensajes/logs**: Frontend → Backend → (REST + API key) → Servicio.
- Frontend nunca se conecta al servicio de notificaciones WhatsApp.

---

## 4. Despliegue Independiente y Docker

El servicio debe poder **desplegarse por sí solo en cualquier entorno** (on-prem, cloud, etc.), sin depender de otro repo para la definición de contenedores.

### 4.1 Contenedores requeridos

- **API del servicio**: aplicación NestJS (API + orquestación de workers, según fases).
- **Base de datos**: la que use el servicio (ej. PostgreSQL para sesiones, canales, API keys, límites). Debe tener su propia definición (imagen oficial o Dockerfile si se personaliza).
- **Redis**: para BullMQ (colas), si aplica.
- **Workers** (cuando existan): contenedores que ejecutan Baileys por canal; pueden ser la misma imagen con distinta configuración.

### 4.2 Dockerfile para la API (buenas prácticas)

- **Multi-stage**:
  - Stage 1 (builder): instalar dependencias, compilar TypeScript/build.
  - Stage 2 (production): solo runtime, dependencias de producción, código compilado.
- **Imagen base**: `node:20-alpine` (o LTS vigente) para reducir tamaño.
- **Usuario no root**: crear usuario y grupo y ejecutar la app con `USER appuser`.
- **`.dockerignore`**: excluir `node_modules`, tests, `.git`, archivos de desarrollo para no inflar el contexto de build.
- **Variables de entorno**: configuración por env (URL BD, Redis, secretos); no hardcodear.
- **Health check**: `HEALTHCHECK` para que el orquestador compruebe que la API responde.
- **Puertos**: exponer solo los necesarios (ej. 3000 para API).

Referencia de prácticas: [Docker best practices](https://docs.docker.com/build/building/best-practices/), multi-stage para Node/NestJS (Alpine, prune production deps).

### 4.3 Base de datos

- Usar **imagen oficial** (ej. `postgres:16-alpine`) en Docker Compose o en el orquestador.
- Si el servicio requiere init scripts (esquema, seeds), documentar o incluir en el repo (ej. `init.sql` o migraciones ejecutadas al arrancar).
- El Dockerfile de la API no debe incluir la BD; la BD es un contenedor/servicio aparte, orquestado por Compose o K8s.

### 4.4 Docker Compose (ejemplo para desarrollo/producción mínima)

- Servicios: `api`, `db` (Postgres), `redis` (si aplica), y opcionalmente `worker` cuando exista.
- Variables de entorno y volúmenes para persistencia de BD y sesiones.
- Red interna para que solo la API (y workers) hablen con BD y Redis; puertos expuestos solo donde haga falta (ej. API al host).

Con esto, el servicio queda desplegable de forma **individual** en cualquier entorno que tenga Docker (o imágenes en un registry para K8s).

---

## 5. Contexto Técnico: Baileys y Sesiones

### 5.1 Qué es Baileys

Librería Node.js que implementa el protocolo Web de WhatsApp; actúa como cliente que se conecta a WhatsApp Web por código.

### 5.2 Autenticación y Sesión

- **Primera vez**: se genera un QR que el usuario escanea (Dispositivos vinculados > Vincular un dispositivo). Tras escanear, Baileys recibe claves; **hay que persistir la sesión** (archivo o BD) para no depender del QR en cada reinicio.
- **Sesión guardada**: en arranques posteriores Baileys puede reconectarse sin nuevo QR mientras la sesión siga válida en el teléfono.

### 5.3 Limitaciones

- API no oficial; cambios de WhatsApp pueden afectar el servicio.
- Riesgo de bloqueo por uso masivo; se aplican estrategias anti-baneo y aislamiento por cliente.

---

## 6. Arquitectura del Sistema

### 6.1 Modelo API + Workers (Multi-Device)

Cada cliente/canal puede tener su sesión aislada en un worker (proceso/contenedor) dedicado.

| Componente                          | Rol                                                                                                                                                                                                                                                    |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **API Principal (NestJS)**          | Auth por API key, CRUD canales, endpoints de notificación y estado. No ejecuta Baileys. Publica trabajos a cola (BullMQ/Redis) y sabe qué worker atiende cada canal. Expone WS (con API key) para QR y estado de sesión hacia el backend del producto. |
| **Workers (Node/NestJS + Baileys)** | Un proceso/contenedor por canal: cargan sesión, mantienen conexión WhatsApp, consumen solo jobs de su `channelId`, aplican retardos y “escribiendo…”. Envían estado (QR, CONECTADO, etc.) a la API.                                                    |
| **Redis + BullMQ**                  | Cola de mensajes por cliente/canal para envío secuencial y controlado.                                                                                                                                                                                 |
| **WebSockets**                      | Workers → API: estados. API → Backend del producto (no frontend): QR y estado de sesión en tiempo real.                                                                                                                                                |

### 6.2 Flujo de Comunicación

- **Backend del producto → API**: REST con API key (log, notificaciones, canales); WS con API key (recibir QR y estado).
- **API → Worker**: vía cola. Ejemplo de job: `{ clientId, channelId, recipient, message }`.
- **Worker → API**: estado (ej. `{ channelId, status: "QR_GENERADO", qr: "..." }` o `{ channelId, status: "CONNECTED" }`).
- **API → Backend del producto**: retransmisión de QR y estado por el WS que el backend abrió con la API key.

### 6.3 Aislamiento

Un fallo o baneo en el worker de un canal no afecta a los demás.

---

## 7. Estrategias Anti-Baneo (Mitigación de Riesgos)

- **Colas por cliente**: Cola dedicada o procesamiento secuencial por cliente para simular un único dispositivo.
- **Retardos variables**: Tiempo aleatorio (ej. 2–10 s) antes de cada envío.
- **Simulación “escribiendo…”**: Enviar estado “typing” unos segundos antes del mensaje.
- **Variación de mensajes (spintax)**: Plantillas con variantes para no repetir el mismo texto.
- **Warm-up**: Límites más estrictos para números recién conectados; relajar con el tiempo.
- **Bidireccionalidad**: Registrar o procesar respuestas cuando sea posible.

---

## 8. Modelo SaaS / Límites por Plan

El servicio es **de pago o parte de un plan**; el uso va limitado por esa parte.

- **API key** asociada a un proyecto/tenant y a un **plan** (o producto que incluye el servicio).
- Límites típicos (definir según negocio): número de canales por proyecto, mensajes por mes, destinatarios, etc.
- La API debe validar API key y aplicar límites antes de encolar o enviar; rechazar con código/mensaje claro cuando se exceda el plan.
- Health y estado de sesión pueden seguir disponibles dentro del límite de canales del plan.

---

## 9. Requisitos Funcionales

### 9.1 Autenticación

- Todos los endpoints REST y la conexión WebSocket requieren **API key** válida (header, ej. `X-API-Key` o `Authorization: Bearer <api_key>`).
- Generación de API key por proyecto/tenant (flujo administrativo o de onboarding; puede ser otro sistema que alimente este servicio).

### 9.2 Endpoint de Logging (Logger)

- **POST** `/api/whatsapp/log` (con API key).
- Body: `message`, `level` (info|warn|error|debug), `timestamp` (opcional), `metadata` (opcional), `recipients`, `channelId` (opcional si multi-canal).
- Validar, formatear según nivel y encolar envío (o enviar en servicio único si no hay multi-tenant aún).

### 9.3 Endpoint de Notificaciones

- **POST** `/notifications` o `/api/notifications` (con API key).
- Body: `channelId`, destinatario(s), mensaje (y opcionales: plantilla, spintax).
- Validar y encolar job en BullMQ para el worker del canal; respetar límites del plan.

### 9.4 Gestión de Canales

- **POST** `/channels`: registrar un nuevo número/canal para el proyecto (asociado a la API key).
- **GET** `/channels/:id/status`: estado de conexión del canal (actualizado por worker vía WS interno).

### 9.5 WebSocket para Backend (QR y estado de sesión)

- Conexión autenticada con API key.
- Eventos enviados al backend: QR cuando se requiere escaneo; estado (CONECTADO, DESCONECTADO, REQUIERE_NUEVO_QR, etc.) por canal.
- El backend usa estos eventos para retransmitir al frontend sin que el frontend se conecte al servicio.

### 9.6 Health / Estado de sesión

- Endpoint o mensaje WS que permita al backend saber si la sesión de un canal está activa o si acabó (para sincronizar UI o lógica).

### 9.7 Gestión de Sesiones WhatsApp

- Autenticación inicial con QR; persistencia de sesión por canal; reconexión automática; si la sesión expira, estado `REQUIERE_NUEVO_QR` y flujo para mostrar QR de nuevo (vía backend).

### 9.8 Niveles de Log (Logger)

- **INFO**, **WARN**, **ERROR**, **DEBUG** con formato coherente en el mensaje enviado por WhatsApp.

---

## 10. Requisitos Técnicos

### 10.1 Stack

- **API**: NestJS.
- **WhatsApp**: Baileys (v6.7.18+).
- **Colas**: BullMQ + Redis.
- **WebSockets**: Socket.io o @nestjs/websockets (canal con API key para backends).
- **BD**: PostgreSQL (recomendado) para sesiones, canales, API keys, límites por plan.
- **Validación**: class-validator.
- **Logging interno**: Winston.

### 10.2 Infraestructura

- **Dockerfile** para la API (multi-stage, Alpine, usuario no root, health check).
- **Docker Compose** (o equivalente) con servicios: API, BD, Redis; y workers cuando existan.
- Producción: Docker Compose inicial; Kubernetes si se escala.

### 10.3 Estructura de Código (Referencia)

```
src/
├── whatsapp/
│   ├── whatsapp.module.ts
│   ├── whatsapp.service.ts
│   ├── whatsapp.controller.ts
│   ├── whatsapp.gateway.ts   # WS con auth API key
│   └── interfaces/
├── notifications/            # Cola y consumo
├── channels/                 # CRUD canales y estado
├── auth/                     # Validación API key (guard, middleware)
├── core/
├── shared/ (dto, enums)
└── config/
```

---

## 11. Plan de Desarrollo por Fases

### Fase 1: Worker Baileys (Prueba de Concepto)

- Un servicio que conecte una cuenta y envíe un mensaje.
- Proyecto Node/NestJS, Baileys, `connection.update` (qr, open, close), guardar/cargar sesión (JSON), `sendMessage(numero, mensaje)`, prueba local con QR.

### Fase 2: API Principal y Colas

- NestJS con **auth por API key**, Channels; BullMQ + Redis.
- **POST** `/notifications` que encola por `channelId`; **POST** `/channels`, **GET** `/channels/:id/status`.
- **POST** `/api/whatsapp/log` con API key. Ningún endpoint público sin API key.

### Fase 3: Orquestación y Comunicación

- Worker en Docker; API lanza contenedores por canal con `CHANNEL_ID` y credenciales.
- WebSocket **Worker → API** con estados (QR, CONNECTED, etc.).
- **API → Backend del producto**: WS autenticado con API key para entregar QR y estado; el backend retransmite al frontend.
- Worker consume de BullMQ solo jobs de su `channelId`; retardos y “escribiendo…”.

### Fase 4: Interfaz de Usuario del Producto y Producción

- En el **backend del producto** (no en este servicio): endpoints o WS para que el frontend obtenga QR y estado (el backend los obtiene del servicio de notificaciones y los sirve al frontend).
- En este servicio: Dockerfile API + BD (Compose), health checks, despliegue independiente documentado.
- Límites por plan aplicados en la API (por API key).
- Aceptación de términos/riesgo de baneo en el producto que integra el servicio (no necesariamente en este repo).

---

## 12. Especificaciones de Implementación (Resumen)

### 12.1 Autenticación API Key

- Guard o middleware que valide `X-API-Key` (o header acordado) en todas las rutas REST y en el handshake del WebSocket.
- Consultar BD o servicio de API keys para validar y asociar proyecto/plan y aplicar límites.

### 12.2 WhatsApp Service (Worker / Servicio único)

- `initialize()`, `sendMessage(phoneNumber, message)`, `sendLogMessage(logData)`.
- `getConnectionStatus()`; manejo de reconexión y emisión de estado al WS interno (API); la API lo reenvía al backend del producto.

### 12.3 Controller (API)

- **POST** `/api/whatsapp/log` (API key) → validar `SendLogDto`, formatear y encolar/enviar.
- **GET** `/api/whatsapp/status` o por canal (API key) → estado de conexión.
- **POST** `/notifications` (API key) → encolar job; validar límites del plan.
- **POST** `/channels`, **GET** `/channels/:id/status` (API key).
- WebSocket: handshake con API key; luego eventos de QR y estado por canal.

### 12.4 DTOs

- `SendLogDto`: message, level, timestamp?, metadata?, recipients?, channelId?.
- DTOs para notificaciones, creación/consulta de canales y (si aplica) health.

---

## 13. Flujos de Trabajo

### 13.1 Inicialización (Worker)

1. Arranque del worker con `CHANNEL_ID`.
2. Carga de sesión existente; intento de reconexión.
3. Si no hay sesión, generación de QR y envío de estado por WS interno a la API; la API lo envía al backend del producto por el WS con API key.

### 13.2 Envío de Logs

1. Backend del producto envía request a **POST** `/api/whatsapp/log` con API key.
2. Servicio valida API key y límites, formateo por nivel, encolado (o envío directo en PoC).
3. Respuesta estandarizada.

### 13.3 Envío de Notificaciones

1. Backend del producto envía **POST** `/notifications` con API key.
2. Servicio valida y encola en BullMQ para el `channelId`; worker consume, aplica retardo y “escribiendo…”, envía.

### 13.4 QR y sesión desconectada (sin delay en la UX)

1. Servicio genera QR o detecta desconexión → envía evento por WS interno (Worker → API).
2. API envía el mismo evento por el WS abierto con el backend del producto (identificado por API key y canal).
3. Backend del producto recibe y retransmite a su frontend (por su WS o API).
4. Usuario ve QR o aviso de desconexión sin que el frontend hable con el servicio.

### 13.5 Errores

- Reconexión automática; registro de errores; códigos HTTP y mensajes claros; rechazo por API key inválida o límite excedido.

---

## 14. Seguridad

- **API key obligatoria** en REST y WebSocket; sin key no hay acceso.
- **Rate limiting** por API key (y por número si aplica): ej. 10 mensajes/minuto por número; cola y backoff exponencial.
- **Validación**: números de teléfono, sanitización y longitud de mensajes.
- **Sesiones**: almacenamiento seguro (encriptación si aplica); rotación y logout por inactividad si se define.
- **Frontend nunca se conecta** al servicio; solo backends autorizados.

---

## 15. Criterios de Aceptación

### Funcionales

- [ ] Deploy independiente con Dockerfile para API y BD (Compose o equivalente).
- [ ] Todos los endpoints y WS requieren API key; rechazo sin key.
- [ ] Backend del producto puede conectarse por WS (con API key) y recibir QR y estado de sesión.
- [ ] Backend puede enviar logs y notificaciones por REST (con API key).
- [ ] Frontend no se conecta al servicio; flujo QR/estado vía backend sin delay apreciable.
- [ ] Límites por plan aplicados (canales, mensajes, etc.) según API key.
- [ ] Reconexión automática y flujo de nuevo QR vía backend.

### Técnicos

- [ ] Dockerfile API: multi-stage, Alpine, usuario no root, health check, .dockerignore.
- [ ] Código según estándares NestJS; configuración por env; tests unitarios cobertura >80%.

### Rendimiento

- [ ] Respuesta API < 2 s; cola estable con carga esperada; eventos WS (QR, estado) entregados con baja latencia al backend.

---

## 16. Limitaciones y Riesgos

- Dependencia de Baileys (no oficial).
- Límites y políticas de WhatsApp; riesgo de bloqueo si no se respetan retardos y buenas prácticas.
- Requiere número válido y sesión activa.
- El servicio no implementa la UI del producto; la UI (QR, avisos) la sirve el backend del producto a su frontend.

---

## 17. Referencias

- [Docker build best practices](https://docs.docker.com/build/building/best-practices/)
- [Baileys GitHub](https://github.com/WhiskeySockets/Baileys) · [Baileys Wiki](https://baileys.wiki)
- [NestJS](https://docs.nestjs.com/)

---

## 18. Versión del Documento

- **Versión**: 2.0
- **Fecha**: Febrero 2025
- **Estado**: Documento base único — deploy independiente (Docker), API key por proyecto, solo backends, integración WS/health sin delay, límites por plan SaaS.
