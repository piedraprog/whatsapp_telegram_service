# Tareas — Servicio de Notificaciones WhatsApp + Telegram

> Cada archivo en esta carpeta es una tarea atómica que un agente puede ejecutar de forma independiente.
> Las tareas se ejecutan en orden numérico; cada una indica sus dependencias.
> Proyecto destino: `whatsapp-notification-api/`

## Fase 1: Foundation

| #   | Tarea               | Archivos principales                                        | Listo   |
| --- | ------------------- | ----------------------------------------------------------- | ------- |
| 01  | Project Scaffolding | `package.json`, `docker-compose.yml`, `src/app.module.ts`   | ✅      |
| 02  | Config Module       | `src/config/`                                               | ✅      |
| 03  | Database Entities   | `src/database/entities/`, `src/database/database.module.ts` | ✅      |
| 04  | Health Module       | `src/health/`                                               | ✅      |
| 05  | API Key Guard       | `src/auth/`                                                 | ✅      |
| 06  | Common Utilities    | `src/common/phone.util.ts`, `src/common/spintax.util.ts`    | ✅      |

## Fase 2: Core WhatsApp

| #   | Tarea                         | Archivos principales                       | Listo |
| --- | ----------------------------- | ------------------------------------------ | ----- |
| 07  | Baileys Auth State PostgreSQL | `src/whatsapp/baileys-auth-state.ts`       | ✅    |
| 08  | Channel Registry              | `src/whatsapp/channel-registry.service.ts` | ✅    |
| 09  | Baileys Session Service       | `src/whatsapp/baileys-session.service.ts`  | ✅    |
| 10  | Channels Module (CRUD)        | `src/channels/`                            | ✅    |

## Fase 3: Notifications & Queues

| #   | Tarea                   | Archivos principales                                       | Listo |
| --- | ----------------------- | ---------------------------------------------------------- | ----- |
| 11  | BullMQ Setup            | `src/queue/` (queue.module.ts, queue.service.ts)           | ✅    |
| 12  | Notifications Enqueue   | `src/notifications/controller + service + dto/`            | ✅    |
| 13  | Notifications Processor | `src/notifications/notifications.processor.ts`             |  ✅   |
| 14  | Logs Endpoint           | `src/notifications/logs.controller.ts`                     |  ✅   |

## Fase 4: WebSocket

| #   | Tarea                           | Archivos principales            | Listo |
| --- | ------------------------------- | ------------------------------- | ----- |
| 15  | WebSocket Gateway               | `src/gateway/events.gateway.ts` | ✅    |
| 16  | WebSocket Events & Subscription | (modifica gateway + processor)  | ✅    |

## Fase 5: Anti-Ban & Production

| #   | Tarea                          | Archivos principales                                | Listo |
| --- | ------------------------------ | --------------------------------------------------- | ----- |
| 17  | Anti-Ban Delays & Composing    | (modifica processor)                                | ✅    |
| 18  | Warm-Up Service                | `src/whatsapp/warmup.service.ts`                    | ✅    |
| 19  | Rate Limiting & Heartbeat      | `src/app.module.ts`, Redis heartbeat                | ✅    |
| 20  | Job Status & Docker Production | `Dockerfile`, `docker-compose.yml`, `.dockerignore` | ✅    |

## Fase T1: Telegram Bot

| #   | Tarea                                 | Archivos principales                         | Listo |
| --- | ------------------------------------- | -------------------------------------------- | ----- |
| 21  | Telegram Entities                     | `src/database/entities/telegram-*.entity.ts` | ✅    |
| 22  | Telegram Channel & Activation         | `src/telegram/`                              | ✅    |
| 23  | Telegram Send & Processor Integration | (modifica processor)                         | ✅    |

## Fase T2: Contingencia wa.me

| #   | Tarea             | Archivos principales        | Listo |
| --- | ----------------- | --------------------------- | ----- |
| 24  | Contingency wa.me | `src/contingency/`          | ✅    |
| 25  | Limit Events      | (modifica gateway + warmup) | ✅    |
