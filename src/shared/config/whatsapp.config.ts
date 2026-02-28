export interface WhatsAppConfig {
  sessionPath: string;
  maxRetries: number;
  retryDelay: number;
  defaultRecipients: string[];
  enableAutoReconnect: boolean;
  /** Si true, se registra envío (y recepción si aplica) de mensajes a nivel debug. Desactivar en producción. */
  debugMessages: boolean;
}

export const whatsappConfig: WhatsAppConfig = {
  sessionPath: process.env.WHATSAPP_SESSION_PATH || './sessions',
  maxRetries: parseInt(process.env.WHATSAPP_MAX_RETRIES || '3'),
  retryDelay: parseInt(process.env.WHATSAPP_RETRY_DELAY || '5000'),
  defaultRecipients: process.env.WHATSAPP_DEFAULT_RECIPIENTS?.split(',') || [],
  enableAutoReconnect: process.env.WHATSAPP_ENABLE_AUTO_RECONNECT === 'true',
  debugMessages: process.env.BAILEYS_DEBUG_MESSAGES === 'true',
};
