# Tarea 12: Notifications Enqueue

> **Fase:** 3 — Notifications & Queues
> **Depende de:** Tareas 05, 06, 11, 03
> **Proyecto:** `whatsapp-notification-api/`

## Objetivo

Crear el módulo de notificaciones con el endpoint `POST /notifications` que valida, calcula TTL, registra en `notification_jobs` y encola en BullMQ.

## Archivos a Crear

| Archivo                                              | Propósito                        |
| ---------------------------------------------------- | -------------------------------- |
| `src/notifications/notifications.module.ts`          | Módulo de notificaciones         |
| `src/notifications/notifications.controller.ts`      | Controller `POST /notifications` |
| `src/notifications/notifications.service.ts`         | Lógica de encolado               |
| `src/notifications/dto/send-notification.dto.ts`     | DTO de entrada                   |
| `src/notifications/dto/notification-response.dto.ts` | DTO de respuesta                 |

## Dependencias de Código

- **Usa:** `Repository<NotificationJob>` de Tarea 03
- **Usa:** `Repository<Channel>` de Tarea 03 (para verificar canal y obtener status)
- **Usa:** `QueueService` de Tarea 11
- **Usa:** `normalizePhone()` de Tarea 06 (`src/common/phone.util.ts`)
- **No importa** WhatsappModule ni BaileysSessionService (evitar circular dep)

## Instrucciones

### DTO `SendNotificationDto`

```typescript
export class SendNotificationDto {
  @IsUUID()
  channelId: string;

  @IsEnum(["whatsapp", "telegram"])
  channelType: "whatsapp" | "telegram";

  @IsString()
  @MaxLength(20)
  recipient: string; // E.164 para WhatsApp, chat_id string para Telegram

  @IsString()
  @MaxLength(4096)
  message: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  priority?: number; // default 5

  @IsOptional()
  @IsInt()
  @Min(0)
  customTtlMs?: number;
}
```

### Controller `POST /notifications`

Recibe `SendNotificationDto`, llama `notificationsService.enqueue(dto)`, retorna `NotificationResponseDto`.

### Service `enqueue(dto)`

1. **Validar canal existe** y pertenece al `companyId` (del JWT payload, ej. `request.jwtPayload.sub` o campo acordado)
2. **Normalizar teléfono** (solo si `channelType === 'whatsapp'`, no para Telegram)
3. **Calcular TTL:**

```typescript
function calculateTTL(dto: SendNotificationDto, channelStatus: string): number {
  if (dto.customTtlMs !== undefined) return dto.customTtlMs; // override manual
  if (dto.type === "log") return 15 * 60 * 1000; // 15 min
  if (channelStatus === "CONNECTED") return 24 * 60 * 60 * 1000; // 24h
  if (channelStatus === "DISCONNECTED") return 4 * 60 * 60 * 1000; // 4h
  return 24 * 60 * 60 * 1000;
}
```

4. **Crear registro `NotificationJob`** en PostgreSQL con status `QUEUED`
5. **Encolar en BullMQ** via `queueService.addJob(channelId, jobData, { priority })`
6. **Retornar:**

```json
{
  "jobId": "uuid",
  "status": "QUEUED",
  "channelStatus": "CONNECTED",
  "ttlMs": 86400000,
  "expiresAt": "2026-02-24T21:00:00Z"
}
```

### Respuesta `NotificationResponseDto`

```typescript
export class NotificationResponseDto {
  jobId: string;
  status: string;
  channelStatus: string;
  ttlMs: number;
  expiresAt: string;
}
```

## Criterios de Aceptación

- [ ] `POST /notifications` con datos válidos → retorna `jobId` y status `QUEUED`
- [ ] Registro creado en `notification_jobs` con todos los campos correctos
- [ ] Job encolado en BullMQ en la cola `notifications:{channelId}`
- [ ] Teléfono inválido para WhatsApp → `400` antes de encolar
- [ ] Canal inexistente → `404`
- [ ] `customTtlMs` sobreescribe el TTL calculado cuando se provee
- [ ] Sin Bearer JWT válido → `401`
