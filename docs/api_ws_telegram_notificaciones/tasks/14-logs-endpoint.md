# Tarea 14: Logs Endpoint

> **Fase:** 3 — Notifications & Queues
> **Depende de:** Tarea 12
> **Proyecto:** `whatsapp-notification-api/`

## Objetivo

Crear el endpoint `POST /logs` como atajo para enviar mensajes de log formateados por nivel (INFO, WARN, ERROR, DEBUG). Internamente reutiliza el sistema de notificaciones.

## Archivos a Crear

| Archivo                                 | Propósito                |
| --------------------------------------- | ------------------------ |
| `src/notifications/logs.controller.ts`  | Controller `POST /logs`  |
| `src/notifications/dto/send-log.dto.ts` | DTO específico para logs |

## Dependencias de Código

- **Usa:** `NotificationsService.enqueue()` de Tarea 12 (reutiliza la lógica de encolado)
- **No crea** nuevos servicios ni módulos, solo un controller adicional en el mismo módulo

## Instrucciones

### DTO `SendLogDto`

```typescript
export class SendLogDto {
  @IsUUID()
  channelId: string;

  @IsString()
  @MaxLength(20)
  recipient: string;

  @IsEnum(["INFO", "WARN", "ERROR", "DEBUG"])
  level: string;

  @IsString()
  @MaxLength(2048)
  message: string;

  @IsOptional()
  metadata?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  timestamp?: string;
}
```

### Controller

```typescript
@Post('logs')
async sendLog(@Body() dto: SendLogDto) {
  const formattedMessage = this.formatLogMessage(dto);

  return this.notificationsService.enqueue({
    channelId: dto.channelId,
    channelType: 'whatsapp', // logs siempre van por WhatsApp
    recipient: dto.recipient,
    message: formattedMessage,
    priority: dto.level === 'ERROR' ? 1 : 5,
    customTtlMs: 15 * 60 * 1000, // logs: TTL de 15 min
  });
}
```

### Formato del mensaje

```typescript
private formatLogMessage(dto: SendLogDto): string {
  const emoji = { INFO: 'ℹ️', WARN: '⚠️', ERROR: '🔴', DEBUG: '🔧' };
  const ts = dto.timestamp || new Date().toISOString();
  let msg = `${emoji[dto.level]} *[${dto.level}]* ${ts}\n\n${dto.message}`;
  if (dto.metadata) {
    msg += `\n\n\`\`\`\n${JSON.stringify(dto.metadata, null, 2)}\n\`\`\``;
  }
  return msg;
}
```

## Criterios de Aceptación

- [ ] `POST /logs` con nivel `ERROR` encola con priority 1 (alta)
- [ ] El mensaje formateado incluye emoji, nivel, timestamp y metadata
- [ ] TTL es 15 minutos (no 24h como notificaciones normales)
- [ ] Reutiliza `NotificationsService.enqueue()` sin duplicar lógica
