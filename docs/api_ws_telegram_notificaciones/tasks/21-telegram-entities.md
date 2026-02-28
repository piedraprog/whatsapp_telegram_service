# Tarea 21: Telegram Entities

> **Fase:** T1 — Telegram Bot
> **Depende de:** Tarea 03
> **Proyecto:** `whatsapp-notification-api/`

## Objetivo

Crear las entidades TypeORM para canales Telegram y destinatarios activados.

## Archivos a Crear

| Archivo                                              | Propósito                            |
| ---------------------------------------------------- | ------------------------------------ |
| `src/database/entities/telegram-channel.entity.ts`   | Datos del bot Telegram por canal     |
| `src/database/entities/telegram-recipient.entity.ts` | Mapa recipient → chat_id de Telegram |

## Archivos a Modificar

| Archivo                           | Cambio                                 |
| --------------------------------- | -------------------------------------- |
| `src/database/entities/index.ts`  | Agregar exports de las nuevas entities |
| `src/database/database.module.ts` | Agregar entities al array de TypeORM   |

## Instrucciones

### 1. Entidad `TelegramChannel`

```typescript
@Entity("telegram_channels")
export class TelegramChannel {
  @PrimaryColumn("uuid")
  id: string; // mismo UUID que el Channel padre

  @Column("uuid")
  companyId: string;

  @Column("text")
  botToken: string; // cifrado con AES-256 (usar encryption.util.ts)

  @Column({ length: 100 })
  botUsername: string;

  @Column({ length: 100, nullable: true })
  displayName: string;

  @Column("text")
  secretToken: string; // para validar webhooks de Telegram

  @Column({ length: 20, default: "active" })
  status: string;

  @CreateDateColumn()
  createdAt: Date;

  @OneToOne(() => Channel)
  @JoinColumn({ name: "id" })
  channel: Channel;
}
```

**⚠️ `botToken` se almacena cifrado** usando `encrypt()` de `src/common/encryption.util.ts` (Tarea 06). Se descifra solo al momento de usarlo para llamar a la API de Telegram.

**⚠️ `secretToken` se genera al registrar el webhook** (string aleatorio de 32 chars) y se usa para validar que los webhooks entrantes realmente vienen de Telegram.

### 2. Entidad `TelegramRecipient`

```typescript
@Entity("telegram_recipients")
@Unique(["channelId", "externalId"])
export class TelegramRecipient {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column("uuid")
  channelId: string;

  @Column({ length: 50 })
  externalId: string; // ID del usuario en el sistema del cliente (e.g., phone, email, order_id)

  @Column({ type: "bigint", nullable: true })
  chatId: number; // chat_id de Telegram, se llena cuando el usuario hace /start

  @Column({ default: false })
  activated: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @Column({ type: "timestamp", nullable: true })
  activatedAt: Date;

  @ManyToOne(() => TelegramChannel)
  @JoinColumn({ name: "channelId" })
  telegramChannel: TelegramChannel;
}
```

### Índices

- `telegram_recipients`: índice único en `(channelId, externalId)` para búsqueda rápida
- `telegram_recipients`: índice en `chatId` para lookup desde webhook

## Criterios de Aceptación

- [ ] Tablas `telegram_channels` y `telegram_recipients` creadas en PostgreSQL
- [ ] `botToken` se guarda cifrado, no en texto plano
- [ ] `secretToken` existe en `telegram_channels` para validación de webhooks
- [ ] Unique constraint en `(channelId, externalId)` de `telegram_recipients`
- [ ] FK entre `telegram_channels.id` y `channels.id` funciona correctamente
