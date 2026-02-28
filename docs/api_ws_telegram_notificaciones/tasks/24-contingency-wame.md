# Tarea 24: Contingency wa.me

> **Fase:** T2 — Contingencia wa.me
> **Depende de:** Tareas 12, 18
> **Proyecto:** `whatsapp-notification-api/`

## Objetivo

Crear el módulo de contingencia que genera links `wa.me` cuando un canal WhatsApp alcanza su límite diario de envío. Esto permite al organizador enviar manualmente los mensajes pendientes.

## Archivos a Crear

| Archivo                                     | Propósito                 |
| ------------------------------------------- | ------------------------- |
| `src/contingency/contingency.module.ts`     | Módulo de contingencia    |
| `src/contingency/contingency.controller.ts` | Endpoints de contingencia |
| `src/contingency/contingency.service.ts`    | Generación de links wa.me |

## Archivos a Modificar

| Archivo                                         | Cambio                                       |
| ----------------------------------------------- | -------------------------------------------- |
| `src/app.module.ts`                             | Importar `ContingencyModule`                 |
| `src/notifications/notifications.controller.ts` | Agregar `PATCH /notifications/:jobId/status` |

## Dependencias de Código

- **Usa:** `Repository<NotificationJob>` de Tarea 03 (para consultar jobs pendientes)
- **Usa:** `Repository<Channel>` de Tarea 03 (para obtener phoneNumber del canal)

## Instrucciones

### 1. Endpoint `GET /channels/:id/contingency-links`

Retorna la lista de jobs `QUEUED` del canal con links wa.me pre-armados:

```typescript
@Get('channels/:id/contingency-links')
async getContingencyLinks(@Param('id', ParseUUIDPipe) channelId: string) {
  return this.contingencyService.generateLinks(channelId);
}
```

### 2. `ContingencyService.generateLinks(channelId)`

```typescript
async generateLinks(channelId: string) {
  // 1. Obtener canal (para phoneNumber del remitente)
  const channel = await this.channelRepo.findOne({ where: { id: channelId } });
  if (!channel) throw new NotFoundException('Canal no encontrado');

  // 2. Obtener jobs QUEUED del canal (que no han expirado)
  const jobs = await this.jobRepo.find({
    where: {
      channelId,
      status: 'QUEUED',
      expiresAt: MoreThan(new Date()),
    },
    order: { priority: 'ASC', queuedAt: 'ASC' },
  });

  // 3. Generar links wa.me para cada job
  return {
    channelId,
    channelPhone: channel.phoneNumber,
    totalPending: jobs.length,
    links: jobs.map(job => ({
      jobId: job.id,
      recipient: job.recipient,
      message: job.message,
      wameLink: `https://wa.me/${job.recipient}?text=${encodeURIComponent(job.message)}`,
      expiresAt: job.expiresAt,
      priority: job.priority,
    })),
  };
}
```

### 3. Endpoint `PATCH /notifications/:jobId/status`

Para que el organizador marque un job como enviado manualmente:

```typescript
@Patch(':jobId/status')
async markManuallySent(
  @Param('jobId', ParseUUIDPipe) jobId: string,
  @Body() body: { status: 'MANUALLY_SENT' },
) {
  if (body.status !== 'MANUALLY_SENT') {
    throw new BadRequestException('Solo se puede marcar como MANUALLY_SENT');
  }

  const job = await this.notificationsService.getJobStatus(jobId);
  if (!job) throw new NotFoundException();
  if (job.status !== 'QUEUED') {
    throw new BadRequestException(`No se puede marcar un job con status ${job.status}`);
  }

  await this.jobRepo.update(jobId, {
    status: 'MANUALLY_SENT',
    deliveredAt: new Date(),
  });

  return { jobId, status: 'MANUALLY_SENT' };
}
```

### Flujo de contingencia completo

1. Canal alcanza límite de warm-up → evento `channel.limit_reached` (Tarea 25)
2. Backend consumidor recibe el evento → muestra al organizador la opción de envío manual
3. Organizador pide links → `GET /channels/:id/contingency-links`
4. Organizador hace clic en cada link wa.me → WhatsApp se abre con mensaje pre-rellenado
5. Organizador envía manualmente → marca `PATCH /notifications/:jobId/status { status: 'MANUALLY_SENT' }`

## Criterios de Aceptación

- [ ] `GET /channels/:id/contingency-links` retorna lista de links wa.me con jobs pendientes
- [ ] Links wa.me se abren correctamente en WhatsApp con el mensaje pre-rellenado
- [ ] Jobs expirados NO aparecen en la lista
- [ ] `PATCH /notifications/:jobId/status` marca job como `MANUALLY_SENT`
- [ ] Solo jobs con status `QUEUED` pueden marcarse como `MANUALLY_SENT`
