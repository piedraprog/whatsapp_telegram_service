# Tarea 07: Baileys Auth State PostgreSQL

> **Fase:** 2 — Core WhatsApp
> **Depende de:** Tarea 03
> **Proyecto:** `whatsapp-notification-api/`

## Objetivo

Implementar un `AuthenticationState` personalizado para Baileys que persiste las credenciales en PostgreSQL en lugar de archivos locales. Esto permite que las sesiones sobrevivan reinicios del contenedor.

## Archivos a Crear

| Archivo                              | Propósito                                              |
| ------------------------------------ | ------------------------------------------------------ |
| `src/whatsapp/baileys-auth-state.ts` | Implementación de `AuthenticationState` con PostgreSQL |

## Dependencias de Código

- **Usa:** `ChannelAuthState` entity de `src/database/entities/channel-auth-state.entity.ts` (Tarea 03)
- **Usa:** `Repository<ChannelAuthState>` inyectado vía TypeORM
- **No importa** ningún otro módulo del servicio (sin riesgo de circular dependency)

## Instrucciones

### Investigar paquete existente primero

Antes de implementar desde cero, evaluar `baileysauth` (npm). Si cubre PostgreSQL y es compatible con la versión de Baileys usada, usarlo directamente. Si no, implementar manualmente:

### Implementación manual

Baileys necesita un objeto con esta interfaz:

```typescript
interface AuthenticationState {
  state: {
    creds: AuthenticationCreds;
    keys: SignalKeyStore;
  };
  saveCreds: () => Promise<void>;
}
```

La función factory debe:

1. **Recibir** `channelId: string` y `repository: Repository<ChannelAuthState>`
2. **Cargar** todos los registros de `channel_auth_state` donde `channelId` coincide
3. **Implementar `keys.get(type, ids)`:** lee de la tabla filtrando por `channelId` y `key` (formato: `{type}-{id}`)
4. **Implementar `keys.set(data)`:** upsert (INSERT ... ON CONFLICT UPDATE) en la tabla
5. **Implementar `saveCreds()`:** guarda las credenciales con key `'creds'`

```typescript
export async function usePostgresAuthState(
  channelId: string,
  repository: Repository<ChannelAuthState>,
): Promise<{ state: AuthenticationState; saveCreds: () => Promise<void> }> {
  // Cargar creds existentes o crear nuevas
  const existingCreds = await repository.findOne({
    where: { channelId, key: "creds" },
  });

  const creds = existingCreds
    ? JSON.parse(existingCreds.value)
    : initAuthCreds(); // de Baileys

  const saveCreds = async () => {
    await repository.upsert(
      { channelId, key: "creds", value: JSON.stringify(creds) },
      { conflictPaths: ["channelId", "key"] },
    );
  };

  const keys = {
    get: async (type: string, ids: string[]) => {
      /* ... */
    },
    set: async (data: Record<string, Record<string, any>>) => {
      /* ... */
    },
  };

  return { state: { creds, keys }, saveCreds };
}
```

### Consideraciones

- **Serialización:** Baileys usa `BufferJSON.toJSON/fromJSON` para serializar/deserializar datos con Buffers. Usar la misma utilidad.
- **Performance:** Cachear los keys en memoria y hacer flush a PostgreSQL en batch para reducir queries.
- **No usar `synchronize: true` en producción** para la tabla `channel_auth_state`.

## Criterios de Aceptación

- [ ] Una sesión Baileys iniciada persiste en PostgreSQL
- [ ] Al reiniciar el proceso, la sesión se carga desde PostgreSQL sin necesitar nuevo QR
- [ ] Múltiples canales tienen auth states independientes (no se mezclan datos)
- [ ] La tabla `channel_auth_state` tiene registros con el `channelId` correcto
