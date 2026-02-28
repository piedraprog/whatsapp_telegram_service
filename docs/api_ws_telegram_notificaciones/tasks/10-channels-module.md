# Tarea 10: Channels Module (CRUD)

> **Fase:** 2 — Core WhatsApp
> **Depende de:** Tareas 05, 09
> **Proyecto:** `whatsapp-notification-api/`

## Objetivo

Crear el módulo de canales con endpoints REST para crear, listar, consultar estado, eliminar y forzar reconexión de canales WhatsApp.

## Archivos a Crear

| Archivo                                  | Propósito                  |
| ---------------------------------------- | -------------------------- |
| `src/channels/channels.module.ts`        | Módulo de canales          |
| `src/channels/channels.controller.ts`    | Endpoints REST             |
| `src/channels/channels.service.ts`       | Lógica de negocio          |
| `src/channels/dto/create-channel.dto.ts` | DTO para crear canal       |
| `src/channels/dto/channel-status.dto.ts` | DTO de respuesta de estado |

## Dependencias de Código

- **Usa:** `Repository<Channel>` de Tarea 03
- **Usa:** `BaileysSessionService` de Tarea 09 (para iniciar/destruir sesiones)
- **Usa:** `ChannelRegistry` de Tarea 08 (para consultar estado en memoria)
- **Importa:** `WhatsappModule` (que exporta ChannelRegistry y BaileysSessionService)

## Instrucciones

### Endpoints

```
POST   /channels              → Crear canal WhatsApp o Telegram
GET    /channels              → Listar canales del proyecto (por companyId)
GET    /channels/:id/status   → Estado actual del canal
DELETE /channels/:id          → Desconectar y eliminar canal
POST   /channels/:id/reconnect → Forzar reconexión
```

### DTO `CreateChannelDto`

```typescript
export class CreateChannelDto {
  @IsEnum(["whatsapp", "telegram"])
  type: "whatsapp" | "telegram"; // Tipo de canal

  @IsOptional()
  @IsString()
  @MaxLength(100)
  displayName?: string;

  // Solo para Telegram (validar condicionalmente):
  @IsOptional()
  @IsString()
  botToken?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  botUsername?: string;
}
```

### `POST /channels` (crear)

1. Validar DTO
2. Extraer `companyId` del JWT payload (ej. `request.jwtPayload.sub` o campo acordado; por ahora aceptar como header opcional o del payload)
3. Si `type === 'whatsapp'`:
   - Crear registro en `channels` con status `CONNECTING`
   - Llamar `baileysSessionService.initSession(channelId, companyId)`
   - Responder con `{ channelId, status: 'CONNECTING', message: 'Escanea el QR enviado por WebSocket' }`
4. Si `type === 'telegram'`: → será implementado en Tarea 22 (retornar 501 por ahora)

### `GET /channels`

- Filtrar por `companyId`
- Retornar lista de canales con id, displayName, status, phoneNumber, createdAt

### `GET /channels/:id/status`

1. Buscar en `ChannelRegistry` primero (estado en memoria, más actualizado)
2. Fallback a DB si no está en registry
3. Retornar: `{ channelId, status, phoneNumber, warmupStatus, dailySentCount, lastHeartbeatAt }`

### `DELETE /channels/:id`

1. Verificar que el canal pertenece al `companyId`
2. Llamar `baileysSessionService.destroySession(channelId)`
3. Borrar registro de DB (CASCADE borra auth_state y jobs)

### `POST /channels/:id/reconnect`

1. Verificar canal existe y pertenece al `companyId`
2. Llamar `baileysSessionService.reconnect(channelId)`
3. Responder con `{ channelId, status: 'CONNECTING' }`

## Criterios de Aceptación

- [ ] `POST /channels` con `type: 'whatsapp'` crea canal y emite QR por WS
- [ ] `GET /channels` lista solo canales del proyecto autenticado
- [ ] `GET /channels/:id/status` retorna estado correcto
- [ ] `DELETE /channels/:id` desconecta y borra todo (canal + auth state + jobs)
- [ ] `POST /channels/:id/reconnect` intenta reconexión
- [ ] Todos los endpoints requieren `Authorization: Bearer <JWT>` (guard global)
