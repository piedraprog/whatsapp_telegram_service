# Tarea 03: Database Entities

> **Fase:** 1 — Foundation
> **Depende de:** Tarea 02
> **Proyecto:** `whatsapp-notification-api/`

## Objetivo

Configurar TypeORM con PostgreSQL y crear las entidades base: `Channel`, `ChannelAuthState` y `NotificationJob`.

## Archivos a Crear

| Archivo                                              | Propósito                              |
| ---------------------------------------------------- | -------------------------------------- |
| `src/database/database.module.ts`                    | Módulo TypeORM con conexión PostgreSQL |
| `src/database/entities/channel.entity.ts`            | Entidad canales WhatsApp               |
| `src/database/entities/channel-auth-state.entity.ts` | Estado de autenticación Baileys        |
| `src/database/entities/notification-job.entity.ts`   | Jobs de notificación                   |
| `src/database/entities/index.ts`                     | Barrel export de todas las entities    |

## Archivos a Modificar

| Archivo             | Cambio                    |
| ------------------- | ------------------------- |
| `src/app.module.ts` | Importar `DatabaseModule` |

## Instrucciones

### 1. Crear `database.module.ts`

Usar `TypeOrmModule.forRootAsync` con `ConfigService` para obtener credenciales:

```typescript
TypeOrmModule.forRootAsync({
  useFactory: (config: ConfigService) => ({
    type: "postgres",
    host: config.get("database.host"),
    port: config.get("database.port"),
    database: config.get("database.name"),
    username: config.get("database.user"),
    password: config.get("database.password"),
    entities: [Channel, ChannelAuthState, NotificationJob],
    synchronize: process.env.NODE_ENV !== "production", // migrations en prod
  }),
  inject: [ConfigService],
});
```

### 2. Entidad `Channel` (tabla `channels`)

```typescript
@Entity("channels")
export class Channel {
  @PrimaryGeneratedColumn("uuid") id: string;
  @Column("uuid") companyId: string;
  @Column({ length: 20, nullable: true }) phoneNumber: string;
  @Column({ length: 100, nullable: true }) displayName: string;
  @Column({ length: 20, default: "CONNECTING" }) status: string;
  // ChannelStatus: CONNECTING | QR_PENDING | CONNECTED | DISCONNECTED
  @Column({ length: 20, default: "WARMUP_INITIAL" }) warmupStatus: string;
  // WarmupStatus: WARMUP_INITIAL | WARMUP_GROWING | WARMED_UP
  @Column({ type: "timestamp", nullable: true }) warmupStartedAt: Date;
  @Column({ type: "int", default: 0 }) dailySentCount: number;
  @Column({ type: "timestamp", nullable: true }) dailyResetAt: Date;
  @Column({ type: "timestamp", nullable: true }) lastHeartbeatAt: Date;
  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}
```

### 3. Entidad `ChannelAuthState` (tabla `channel_auth_state`)

Primary key compuesta `(channelId, key)`:

```typescript
@Entity("channel_auth_state")
export class ChannelAuthState {
  @PrimaryColumn("uuid") channelId: string;
  @PrimaryColumn({ length: 255 }) key: string;
  @Column("jsonb") value: any;
  @UpdateDateColumn() updatedAt: Date;

  @ManyToOne(() => Channel, { onDelete: "CASCADE" })
  @JoinColumn({ name: "channelId" })
  channel: Channel;
}
```

### 4. Entidad `NotificationJob` (tabla `notification_jobs`)

```typescript
@Entity("notification_jobs")
export class NotificationJob {
  @PrimaryColumn("uuid") id: string; // generado al encolar, NO autoincrement
  @Column("uuid") companyId: string;
  @Column("uuid") channelId: string;
  @Column({ length: 20, default: "whatsapp" }) channelType: string;
  @Column({ length: 20 }) recipient: string;
  @Column("text") message: string;
  @Column({ length: 20, default: "notification" }) type: string;
  @Column({ type: "int", default: 5 }) priority: number;
  @Column({ length: 20, default: "QUEUED" }) status: string;
  // status: QUEUED | PROCESSING | DELIVERED | FAILED | EXPIRED | MANUALLY_SENT
  @Column("int") ttlMs: number;
  @Column("timestamp") expiresAt: Date;
  @CreateDateColumn() queuedAt: Date;
  @Column({ type: "timestamp", nullable: true }) deliveredAt: Date;
  @Column({ type: "text", nullable: true }) error: string;
  @Column({ length: 100, nullable: true }) bullJobId: string;

  @ManyToOne(() => Channel)
  @JoinColumn({ name: "channelId" })
  channel: Channel;
}
```

### 5. Enums como constantes

Crear `src/database/enums/` con:

- `channel-status.enum.ts`: `CONNECTING`, `QR_PENDING`, `CONNECTED`, `DISCONNECTED`
- `warmup-status.enum.ts`: `WARMUP_INITIAL`, `WARMUP_GROWING`, `WARMED_UP`
- `job-status.enum.ts`: `QUEUED`, `PROCESSING`, `DELIVERED`, `FAILED`, `EXPIRED`, `MANUALLY_SENT`
- `channel-type.enum.ts`: `WHATSAPP`, `TELEGRAM`

**Usar string enums de TypeScript** (no enums de PostgreSQL) para flexibilidad.

## Criterios de Aceptación

- [ ] `npm run start:dev` arranca y crea las tablas automáticamente en PostgreSQL
- [ ] Las tablas `channels`, `channel_auth_state`, `notification_jobs` existen con las columnas correctas
- [ ] La PK compuesta de `channel_auth_state` funciona correctamente
- [ ] Los enums son importables desde `src/database/enums/`
