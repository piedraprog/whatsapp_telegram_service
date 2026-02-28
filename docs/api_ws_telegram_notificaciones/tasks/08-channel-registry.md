# Tarea 08: Channel Registry

> **Fase:** 2 — Core WhatsApp
> **Depende de:** Tarea 03
> **Proyecto:** `whatsapp-notification-api/`

## Objetivo

Crear el singleton `ChannelRegistry` que mantiene en memoria el mapa de sesiones Baileys activas. Es el punto central de acceso a los sockets de cada canal.

## Archivos a Crear

| Archivo                                              | Propósito                              |
| ---------------------------------------------------- | -------------------------------------- |
| `src/whatsapp/channel-registry.service.ts`           | Singleton Map<channelId, ChannelEntry> |
| `src/whatsapp/interfaces/channel-entry.interface.ts` | Interfaz del registro por canal        |
| `src/whatsapp/whatsapp.module.ts`                    | Módulo que exporta ChannelRegistry     |

## Dependencias de Código

- **Usa:** enums de `src/database/enums/channel-status.enum.ts` (Tarea 03)
- **No importa** entities ni repositorios directamente (evitar circular deps con database)
- **Exporta:** `ChannelRegistry` para que otros módulos lo inyecten

## Instrucciones

### 1. Interfaz `ChannelEntry`

```typescript
// src/whatsapp/interfaces/channel-entry.interface.ts
import { WASocket } from "baileys";
import { ChannelStatus } from "../../database/enums/channel-status.enum";

export interface ChannelEntry {
  socket: WASocket;
  status: ChannelStatus;
  heartbeatAt: Date;
  companyId: string;
  channelId: string;
}
```

### 2. `ChannelRegistry` service

```typescript
@Injectable()
export class ChannelRegistry {
  private channels = new Map<string, ChannelEntry>();

  get(channelId: string): ChannelEntry | undefined;
  set(channelId: string, entry: ChannelEntry): void;
  delete(channelId: string): void;
  getAll(): Map<string, ChannelEntry>;
  getByCompany(companyId: string): ChannelEntry[];
  getByStatus(status: ChannelStatus): ChannelEntry[];
  updateStatus(channelId: string, status: ChannelStatus): void;
  updateHeartbeat(channelId: string): void;
  has(channelId: string): boolean;
  size(): number;
}
```

**Importante:** Este servicio es solo un Map en memoria. No tiene lógica de Baileys ni acceso a base de datos. Es un registro puro.

### 3. `WhatsappModule`

```typescript
@Module({
  providers: [ChannelRegistry],
  exports: [ChannelRegistry],
})
export class WhatsappModule {}
```

**Nota:** Este módulo se irá expandiendo en las tareas 07 y 09 con más servicios. Por ahora solo exporta `ChannelRegistry`.

## Criterios de Aceptación

- [ ] `ChannelRegistry` funciona como singleton (una sola instancia en toda la app)
- [ ] `set()` / `get()` / `delete()` operan correctamente
- [ ] `getByCompany()` filtra por `companyId`
- [ ] `updateHeartbeat()` actualiza el timestamp sin afectar otros campos
