const fs = require('fs');
const path = require('path');

const srcDir = path.join(__dirname, 'src');

const moveMap = {
  // Config
  'config/configuration.ts': 'shared/config/configuration.ts',
  'config/env.validation.ts': 'shared/config/env.validation.ts',
  // Database
  'database/database.module.ts': 'shared/database/database.module.ts',
  'database/entities/channel-auth-state.entity.ts':
    'modules/channels/domain/entities/channel-auth-state.entity.ts',
  'database/entities/channel.entity.ts': 'modules/channels/domain/entities/channel.entity.ts',
  'database/entities/notification-job.entity.ts':
    'modules/notifications/domain/entities/notification-job.entity.ts',
  'database/entities/telegram-channel.entity.ts':
    'modules/telegram-recipients/domain/entities/telegram-channel.entity.ts',
  'database/entities/telegram-recipient.entity.ts':
    'modules/telegram-recipients/domain/entities/telegram-recipient.entity.ts',
  'database/enums/channel-status.enum.ts': 'shared/enums/channel-status.enum.ts',
  'database/enums/channel-type.enum.ts': 'shared/enums/channel-type.enum.ts',
  'database/enums/job-status.enum.ts': 'shared/enums/job-status.enum.ts',
  'database/enums/warmup-status.enum.ts': 'shared/enums/warmup-status.enum.ts',
  // Common
  'common/encryption.util.ts': 'shared/utils/encryption.util.ts',
  'common/phone.util.ts': 'shared/utils/phone.util.ts',
  'common/spintax.util.ts': 'shared/utils/spintax.util.ts',
  'common/config/whatsapp.config.ts': 'shared/config/whatsapp.config.ts',
  'common/enums/log-level.enum.ts': 'shared/enums/log-level.enum.ts',
  'common/interceptors/response.interceptor.ts': 'shared/interceptors/response.interceptor.ts',
  'common/interfaces/response.interface.ts': 'shared/interfaces/response.interface.ts',
  // Queue
  'queue/queue.module.ts': 'shared/queue/queue.module.ts',
  'queue/queue.service.ts': 'shared/queue/queue.service.ts',

  // Auth
  'auth/api-key.guard.ts': 'modules/auth/infrastructure/http/api-key.guard.ts',
  'auth/auth.controller.ts': 'modules/auth/infrastructure/http/auth.controller.ts',
  'auth/auth.module.ts': 'modules/auth/auth.module.ts',
  'auth/public.decorator.ts': 'modules/auth/infrastructure/http/public.decorator.ts',
  'auth/dto/auth-token.dto.ts': 'modules/auth/infrastructure/http/dto/auth-token.dto.ts',

  // Channels
  'channels/channels.controller.ts': 'modules/channels/infrastructure/http/channels.controller.ts',
  'channels/channels.module.ts': 'modules/channels/channels.module.ts',
  'channels/channels.service.ts': 'modules/channels/application/use-cases/channels.service.ts',
  'channels/dto/channel-status.dto.ts':
    'modules/channels/infrastructure/http/dto/channel-status.dto.ts',
  'channels/dto/create-channel.dto.ts':
    'modules/channels/infrastructure/http/dto/create-channel.dto.ts',
  'channels/dto/request-pairing-code.dto.ts':
    'modules/channels/infrastructure/http/dto/request-pairing-code.dto.ts',

  // Contingency
  'contingency/contingency.controller.ts': 'modules/contingency/contingency.controller.ts',
  'contingency/contingency.module.ts': 'modules/contingency/contingency.module.ts',
  'contingency/contingency.service.ts':
    'modules/contingency/application/use-cases/contingency.service.ts',

  // Health
  'health/health.controller.ts': 'modules/health/health.controller.ts',
  'health/health.module.ts': 'modules/health/health.module.ts',

  // Notifications
  'notifications/notifications.controller.ts':
    'modules/notifications/infrastructure/http/notifications.controller.ts',
  'notifications/notifications.module.ts': 'modules/notifications/notifications.module.ts',
  'notifications/notifications.processor.ts':
    'modules/notifications/infrastructure/queue/notifications.processor.ts',
  'notifications/notifications.service.ts':
    'modules/notifications/application/use-cases/notifications.service.ts',
  'notifications/logs.controller.ts':
    'modules/notifications/infrastructure/http/logs.controller.ts',
  'notifications/dto/notification-response.dto.ts':
    'modules/notifications/infrastructure/http/dto/notification-response.dto.ts',
  'notifications/dto/send-log.dto.ts':
    'modules/notifications/infrastructure/http/dto/send-log.dto.ts',
  'notifications/dto/send-notification.dto.ts':
    'modules/notifications/infrastructure/http/dto/send-notification.dto.ts',

  // Telegram
  'telegram/telegram-channel.service.ts':
    'modules/telegram-recipients/application/use-cases/telegram-channel.service.ts',
  'telegram/telegram-send.service.ts':
    'modules/telegram-recipients/application/use-cases/telegram-send.service.ts',
  'telegram/telegram.controller.ts':
    'modules/telegram-recipients/infrastructure/http/telegram.controller.ts',
  'telegram/telegram.module.ts': 'modules/telegram-recipients/telegram-recipients.module.ts',
  'telegram/dto/generate-activation-link.dto.ts':
    'modules/telegram-recipients/infrastructure/http/dto/generate-activation-link.dto.ts',
  'telegram/dto/register-telegram.dto.ts':
    'modules/telegram-recipients/infrastructure/http/dto/register-telegram.dto.ts',

  // Whatsapp
  'whatsapp/anti-ban.util.ts': 'modules/channels/infrastructure/whatsapp/anti-ban.util.ts',
  'whatsapp/baileys-auth-state.ts':
    'modules/channels/infrastructure/whatsapp/baileys-auth-state.ts',
  'whatsapp/baileys-session.service.ts':
    'modules/channels/infrastructure/whatsapp/baileys-session.service.ts',
  'whatsapp/channel-registry.service.ts':
    'modules/channels/infrastructure/whatsapp/channel-registry.service.ts',
  'whatsapp/heartbeat.service.ts': 'modules/channels/infrastructure/whatsapp/heartbeat.service.ts',
  'whatsapp/rate-limiter.service.ts':
    'modules/channels/infrastructure/whatsapp/rate-limiter.service.ts',
  'whatsapp/warmup.service.ts': 'modules/channels/infrastructure/whatsapp/warmup.service.ts',
  'whatsapp/whatsapp.module.ts': 'modules/channels/whatsapp.module.ts', // will delete later
  'whatsapp/interfaces/channel-entry.interface.ts':
    'modules/channels/infrastructure/whatsapp/interfaces/channel-entry.interface.ts',
  'bot/whatsapp/interfaces/log-message.interface.ts':
    'modules/channels/infrastructure/whatsapp/interfaces/log-message.interface.ts',
  'bot/whatsapp/interfaces/whatsapp-session.interface.ts':
    'modules/channels/infrastructure/whatsapp/interfaces/whatsapp-session.interface.ts',

  // Gateway (ws)
  'gateway/events.gateway.ts': 'modules/channels/infrastructure/websocket/events.gateway.ts',
  'gateway/gateway.module.ts': 'modules/channels/infrastructure/websocket/gateway.module.ts',
  'gateway/events/event-payloads.ts':
    'modules/channels/infrastructure/websocket/events/event-payloads.ts',
};

// Mover archivos
for (const [oldPath, newPath] of Object.entries(moveMap)) {
  const fullOldPath = path.join(srcDir, oldPath);
  const fullNewPath = path.join(srcDir, newPath);

  if (fs.existsSync(fullOldPath)) {
    fs.mkdirSync(path.dirname(fullNewPath), { recursive: true });
    fs.renameSync(fullOldPath, fullNewPath);
    console.log(`Moved: ${oldPath} -> ${newPath}`);
  }
}

// Eliminar carpetas viejas
const dirsToRemove = [
  'api',
  'auth',
  'bot',
  'channels',
  'common',
  'config',
  'contingency',
  'database',
  'gateway',
  'health',
  'notifications',
  'queue',
  'telegram',
  'whatsapp',
  'ws',
];

for (const dir of dirsToRemove) {
  const fullDir = path.join(srcDir, dir);
  if (fs.existsSync(fullDir)) {
    fs.rmSync(fullDir, { recursive: true, force: true });
    console.log(`Removed directory: ${dir}`);
  }
}

// Actualizar imports usando un script regex super genérico (pero para este caso específico lo haré en el siguiente paso para asegurar compilación exacta).
console.log('Reorganización completada. Archivos movidos y carpetas limpias.');
