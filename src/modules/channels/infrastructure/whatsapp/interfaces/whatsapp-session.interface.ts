export interface WhatsAppSession {
  id: number;
  sessionId: string;
  phoneNumber?: string;
  sessionData: any;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}
