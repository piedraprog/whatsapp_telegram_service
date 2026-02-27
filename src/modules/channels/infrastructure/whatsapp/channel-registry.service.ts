import { Injectable } from '@nestjs/common';
import type { ChannelStatus } from '../../../../shared/enums/channel-status.enum';
import type { ChannelEntry } from './interfaces/channel-entry.interface';

/**
 * Registro en memoria de sesiones Baileys activas por canal.
 * Punto central de acceso a los sockets de cada canal.
 * No accede a base de datos ni contiene lógica de Baileys.
 */
@Injectable()
export class ChannelRegistry {
  private readonly channels = new Map<string, ChannelEntry>();

  get(channelId: string): ChannelEntry | undefined {
    return this.channels.get(channelId);
  }

  set(channelId: string, entry: ChannelEntry): void {
    this.channels.set(channelId, entry);
  }

  delete(channelId: string): void {
    this.channels.delete(channelId);
  }

  getAll(): Map<string, ChannelEntry> {
    return new Map(this.channels);
  }

  getByCompany(companyId: string): ChannelEntry[] {
    return Array.from(this.channels.values()).filter((entry) => entry.companyId === companyId);
  }

  getByStatus(status: ChannelStatus): ChannelEntry[] {
    return Array.from(this.channels.values()).filter((entry) => entry.status === status);
  }

  updateStatus(channelId: string, status: ChannelStatus): void {
    const entry = this.channels.get(channelId);
    if (entry) {
      this.channels.set(channelId, { ...entry, status });
    }
  }

  setQr(channelId: string, qr: string, expiresAt: Date): void {
    const entry = this.channels.get(channelId);
    if (entry) {
      this.channels.set(channelId, { ...entry, qr, qrExpiresAt: expiresAt });
    }
  }

  clearQr(channelId: string): void {
    const entry = this.channels.get(channelId);
    if (entry) {
      this.channels.set(channelId, { ...entry, qr: undefined, qrExpiresAt: undefined });
    }
  }

  getQr(channelId: string): { qr: string; expiresAt: Date } | null {
    const entry = this.channels.get(channelId);
    if (!entry?.qr || !entry.qrExpiresAt) return null;
    if (new Date() >= entry.qrExpiresAt) return null;
    return { qr: entry.qr, expiresAt: entry.qrExpiresAt };
  }

  updateHeartbeat(channelId: string): void {
    const entry = this.channels.get(channelId);
    if (entry) {
      this.channels.set(channelId, { ...entry, heartbeatAt: new Date() });
    }
  }

  has(channelId: string): boolean {
    return this.channels.has(channelId);
  }

  size(): number {
    return this.channels.size;
  }
}
