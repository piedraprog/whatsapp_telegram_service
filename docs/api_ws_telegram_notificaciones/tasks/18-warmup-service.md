# Tarea 18: Warm-Up Service

> **Fase:** 5 — Anti-Ban & Production
> **Depende de:** Tareas 03, 08
> **Proyecto:** `whatsapp-notification-api/`

## Objetivo

Implementar el servicio de warm-up que controla cuántos mensajes puede enviar un canal WhatsApp por día según su antigüedad, para evitar baneos por actividad irregular.

## Archivos a Crear

| Archivo                          | Propósito                           |
| -------------------------------- | ----------------------------------- |
| `src/whatsapp/warmup.service.ts` | Lógica de warm-up y límites diarios |

## Archivos a Modificar

| Archivo                           | Cambio                                         |
| --------------------------------- | ---------------------------------------------- |
| `src/whatsapp/whatsapp.module.ts` | Agregar `WarmupService` como provider y export |

## Dependencias de Código

- **Usa:** `Repository<Channel>` de Tarea 03 (para leer/actualizar warmupStatus, dailySentCount)
- **Usa:** `ChannelRegistry` de Tarea 08 (para verificar canales activos)
- **Emite:** `EventEmitter2` evento `channel.limit_reached` cuando se alcanza el límite

## Instrucciones

### Estados de warm-up

| Estado           | Definición              | Límite diario    |
| ---------------- | ----------------------- | ---------------- |
| `WARMUP_INITIAL` | Días 1-3 desde creación | 25 mensajes/día  |
| `WARMUP_GROWING` | Días 4-14               | 100 mensajes/día |
| `WARMED_UP`      | Día 15+                 | 500 mensajes/día |

### Métodos del servicio

```typescript
@Injectable()
export class WarmupService {
  /**
   * Retorna el límite diario actual para un canal.
   */
  getDailyLimit(channel: Channel): number;

  /**
   * Verifica si el canal puede enviar un mensaje más.
   * @returns true si puede, false si alcanzó el límite
   */
  canSend(channel: Channel): boolean;

  /**
   * Incrementa el contador diario y verifica si alcanzó el límite.
   * Si alcanzó el límite, emite evento channel.limit_reached.
   * @returns true si se pudo incrementar, false si ya estaba en el límite
   */
  async incrementAndCheck(channelId: string): Promise<boolean>;

  /**
   * Job que corre una vez al día (cron) para:
   * 1. Resetear dailySentCount a 0 para todos los canales
   * 2. Evaluar si un canal debe avanzar de estado de warm-up
   */
  @Cron('0 0 * * *') // midnight diario
  async dailyReset(): Promise<void>;
}
```

### Progresión de estado (en `dailyReset`)

```typescript
const daysSinceCreation = differenceInDays(new Date(), channel.createdAt);

if (channel.warmupStatus === "WARMUP_INITIAL" && daysSinceCreation >= 3) {
  channel.warmupStatus = "WARMUP_GROWING";
}
if (channel.warmupStatus === "WARMUP_GROWING" && daysSinceCreation >= 14) {
  channel.warmupStatus = "WARMED_UP";
}
```

### Integración con el Processor (Tarea 13)

El processor debe llamar `warmupService.canSend(channel)` **antes** de enviar cada mensaje WhatsApp. Si retorna `false`:

- No enviar el mensaje
- Re-encolar el job con delay (o dejar en cola para el día siguiente)
- Emitir evento `channel.limit_reached`

**⚠️ Esta integración en el processor se hace como parte de esta tarea**, modificando `notifications.processor.ts`.

### Instalar @nestjs/schedule para cron

```bash
npm i @nestjs/schedule
```

Registrar en `app.module.ts`:

```typescript
ScheduleModule.forRoot();
```

## Criterios de Aceptación

- [ ] Canal nuevo (día 1): límite de 25 mensajes/día
- [ ] Después de 3 días: límite sube a 100
- [ ] Después de 14 días: límite sube a 500
- [ ] Al alcanzar el límite diario, se emite `channel.limit_reached`
- [ ] Cron resetea contadores a medianoche
- [ ] Al alcanzar límite, el processor NO envía más mensajes y los re-encola
