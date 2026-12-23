export type MessagingProviderType = 'BAILEYS' | 'WHATSAPP_CLOUD_API';

export interface SendMediaInput {
  channelId: string;
  recipient: string;
  mediaUrl: string;
  caption?: string;
}

/**
 * Contrato pluggable para proveedores de mensajería WhatsApp.
 * Permite operar con Baileys 7.x hoy y enchufar Meta WhatsApp Cloud API sin cambiar las colas ni el backend.
 */
export interface IMessagingProvider {
  readonly providerType: MessagingProviderType;

  initSession(channelId: string, companyId: string): Promise<void>;

  destroySession(channelId: string): Promise<void>;

  sendMessage(channelId: string, recipient: string, text: string): Promise<void>;

  sendMedia?(input: SendMediaInput): Promise<void>;
}
