import type { Repository } from 'typeorm';
import { In } from 'typeorm';
import {
  initAuthCreds,
  BufferJSON,
  proto,
  type AuthenticationCreds,
  type AuthenticationState,
  type SignalDataTypeMap,
  type SignalDataSet,
} from '@whiskeysockets/baileys';
import type { ChannelAuthState } from '../../domain/entities/channel-auth-state.entity';

const CREDS_KEY = 'creds';

/**
 * Serializa un valor para guardar en JSONB (convierte Buffer/Uint8Array a objeto plano).
 */
function serializeForDb<T>(data: T): Record<string, unknown> {
  const str = JSON.stringify(data, BufferJSON.replacer);
  return JSON.parse(str) as Record<string, unknown>;
}

/**
 * Deserializa un valor leído de JSONB (restaura Buffer/Uint8Array).
 */
function deserializeFromDb<T>(value: Record<string, unknown>): T {
  const str = JSON.stringify(value);
  return JSON.parse(str, BufferJSON.reviver) as T;
}

/**
 * Crea un AuthenticationState de Baileys que persiste credenciales y keys en PostgreSQL.
 * Permite que las sesiones sobrevivan reinicios del proceso.
 *
 * @param channelId - ID del canal (UUID)
 * @param repository - Repositorio TypeORM de ChannelAuthState
 * @returns state y saveCreds para usar en makeWASocket({ auth: ... })
 */
export async function usePostgresAuthState(
  channelId: string,
  repository: Repository<ChannelAuthState>,
): Promise<{ state: AuthenticationState; saveCreds: () => Promise<void> }> {
  const keyCache = new Map<string, unknown>();

  const existingCredsRow = await repository.findOne({
    where: { channelId, key: CREDS_KEY },
  });

  const creds: AuthenticationCreds = existingCredsRow
    ? deserializeFromDb<AuthenticationCreds>(existingCredsRow.value as Record<string, unknown>)
    : initAuthCreds();

  const saveCreds = async (): Promise<void> => {
    await repository.upsert(
      {
        channelId,
        key: CREDS_KEY,
        value: serializeForDb(creds),
      } as Parameters<Repository<ChannelAuthState>['upsert']>[0],
      { conflictPaths: ['channelId', 'key'] },
    );
  };

  const keys = {
    get: async <T extends keyof SignalDataTypeMap>(
      type: T,
      ids: string[],
    ): Promise<{ [id: string]: SignalDataTypeMap[T] }> => {
      const result: { [id: string]: SignalDataTypeMap[T] } = {};
      const toFetch = ids.filter((id) => !keyCache.has(`${type}-${id}`));

      if (toFetch.length > 0) {
        const keysToLoad = toFetch.map((id) => `${type}-${id}`);
        const rows = await repository.find({
          where: { channelId, key: In(keysToLoad) },
        });
        for (const row of rows) {
          const id = row.key.slice(type.length + 1);
          let value = deserializeFromDb(
            row.value as Record<string, unknown>,
          ) as SignalDataTypeMap[T];
          if (type === 'app-state-sync-key' && value) {
            value = proto.Message.AppStateSyncKeyData.create(
              value as unknown as proto.Message.IAppStateSyncKeyData,
            ) as unknown as SignalDataTypeMap[T];
          }
          keyCache.set(`${type}-${id}`, value);
          result[id] = value;
        }
      }

      for (const id of ids) {
        const cached = keyCache.get(`${type}-${id}`);
        if (cached !== undefined) {
          result[id] = cached as SignalDataTypeMap[T];
        }
      }

      return result;
    },

    set: async (data: SignalDataSet): Promise<void> => {
      const toUpsert: Array<{ channelId: string; key: string; value: Record<string, unknown> }> =
        [];
      const toDelete: string[] = [];

      for (const category of Object.keys(data) as (keyof SignalDataTypeMap)[]) {
        const map = data[category];
        if (!map) continue;
        for (const id of Object.keys(map)) {
          const value = map[id];
          const key = `${category}-${id}`;
          if (value === null || value === undefined) {
            keyCache.delete(key);
            toDelete.push(key);
          } else {
            keyCache.set(key, value);
            toUpsert.push({
              channelId,
              key,
              value: serializeForDb(value),
            });
          }
        }
      }

      if (toDelete.length > 0) {
        await repository.delete({ channelId, key: In(toDelete) });
      }
      if (toUpsert.length > 0) {
        await repository.upsert(toUpsert as Parameters<Repository<ChannelAuthState>['upsert']>[0], {
          conflictPaths: ['channelId', 'key'],
        });
      }
    },
  };

  return {
    state: { creds, keys },
    saveCreds,
  };
}
