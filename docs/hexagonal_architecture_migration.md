# Plan de Migración a Arquitectura Hexagonal

Este documento detalla el plan de reorganización del proyecto `whatsapp-notification-api` para adoptar una Arquitectura Hexagonal utilizando NestJS.

## Objetivos
*   **Separación de Responsabilidades:** Aislar la lógica de negocio (Dominio) de los detalles de implementación (Infraestructura).
*   **Mantenibilidad:** Facilitar la actualización de dependencias externas sin afectar el núcleo del sistema.
*   **Escalabilidad:** Estructurar el código de manera que sea fácil añadir nuevos módulos o canales de comunicación.

## Estructura de Carpetas Objetivo

```text
src/
├── modules/                # Módulos Funcionales
│   ├── auth/               # Autenticación y Seguridad
│   ├── channels/           # Gestión de Canales (WhatsApp)
│   ├── notifications/      # Orquestación de Envíos y Colas
│   ├── telegram-recipients/# Gestión de Bots y Destinatarios de Telegram
│   ├── contingency/        # Enlaces de Contingencia y Recuperación
│   └── health/              # Monitoreo del Sistema
├── shared/                 # Recursos Compartidos (Cross-cutting concerns)
│   ├── config/             # Configuración Global y Validación
│   ├── database/           # Módulo de Base de Datos y Entidades Base
│   ├── enums/              # Enums Compartidos
│   ├── queue/              # Módulo de BullMQ y Redis
│   ├── utils/              # Funciones de Utilidad (Encryption, Phone, Spintax)
│   ├── interceptors/       # Interceptores de Respuesta
│   └── interfaces/         # Interfaces Comunes
└── app.module.ts           # Módulo Raíz (Compositor de la aplicación)
```

## Capas dentro de cada Módulo

Cada módulo sigue internamente la estructura:
1.  **Domain:** Entidades de negocio y reglas core.
2.  **Application:** Casos de uso y servicios que orquestan el negocio.
3.  **Infrastructure:**
    *   `http/`: Controladores, DTOs de entrada y decoradores.
    *   `whatsapp/` / `telegram/`: Adaptadores externos específicos.
    *   `websocket/`: Gateways de eventos en tiempo real.
    *   `queue/`: Procesadores de colas/background tasks.

## Fases de la Migración

### Fase 1: Base Compartida (Shared)
*   [x] Crear `shared/config` (configuration.ts, env.validation.ts).
*   [x] Crear `shared/database` (database.module.ts).
*   [x] Crear `shared/enums` (index.ts, channel-status.enum.ts, etc.).
*   [x] Crear `shared/queue` (queue.module.ts, queue.service.ts).
*   [x] Crear `shared/utils` (encryption.util.ts, phone.util.ts, spintax.util.ts).

### Fase 2: Módulos Core
1.  **Auth:** Mover lógica de seguridad y guards.
2.  **Channels:** Migrar lógica de Baileys, registro de canales y websockets.
3.  **Telegram-Recipients:** Separar la gestión de Telegram del módulo de notificaciones general.
4.  **Notifications:** Implementar el orquestador que usa la cola de Redis y delega el envío según el tipo de canal.

### Fase 3: Módulos de Soporte
*   [x] **Contingency:** Lógica para consultar jobs pendientes por canal.
*   [x] **Health:** Endpoint de estado del servicio.

### Fase 4: Limpieza y Verificación
*   [x] Ejecutar script de reorganización (`reorganize.js`).
*   [x] Eliminar directorios fuente obsoletos.
*   [x] Corregir imports relativos rotos en todos los archivos.
*   [x] Verificar compilación con `bun run build`.

## Reglas de Dependencias
*   Los módulos deben comunicarse preferiblemente a través de servicios inyectados.
*   Uso de `forwardRef` solo cuando sea estrictamente necesario para evitar dependencias circulares (ej: `Channels` <-> `Notifications`).
*   La lógica de persistencia (TypeORM) reside en la capa de infraestructura, pero las entidades definen el modelo en la capa de dominio.
