jest.mock('@whiskeysockets/baileys', () => ({
  __esModule: true,
  default: jest.fn(),
  Browsers: { ubuntu: jest.fn(() => ['Ubuntu', 'Chrome', '22.04.4']) },
  DisconnectReason: {
    connectionClosed: 428,
    connectionLost: 408,
    timedOut: 408,
    restartRequired: 515,
    loggedOut: 401,
  },
  fetchLatestBaileysVersion: jest.fn(async () => ({ version: [2, 3000, 0], isLatest: true })),
  initAuthCreds: jest.fn(() => ({})),
  BufferJSON: { replacer: undefined, reviver: undefined },
}));

import { UnauthorizedException } from '@nestjs/common';
import {
  encryptJsonValue,
  decryptJsonValue,
  isEncryptedEnvelope,
} from '../shared/utils/encryption.util';
import { normalizePhone } from '../shared/utils/phone.util';
import { TokenIssuerGuard } from '../modules/auth/infrastructure/http/token-issuer.guard';
import { NotificationsProcessorService } from '../modules/notifications/infrastructure/queue/notifications.processor';
import { JobStatus } from '../shared/enums/job-status.enum';

describe('WhatsApp Notification API — Reliability, Idempotency & Security', () => {
  describe('AES-256-GCM auth-state encryption', () => {
    it('encrypts and decrypts payloads round-trip and reads legacy plaintext rows', () => {
      const secret = 'test-auth-state-secret-32-chars';
      const plain = { me: { id: '593991234567@s.whatsapp.net' }, noiseKey: 'abc' };

      const encrypted = encryptJsonValue(plain, secret);
      expect(isEncryptedEnvelope(encrypted)).toBe(true);
      expect(decryptJsonValue(encrypted, secret)).toEqual(plain);

      // Backward compatibility for legacy unencrypted JSONB rows
      expect(decryptJsonValue(plain, secret)).toEqual(plain);
    });

    it('rejects tampered ciphertext tags', () => {
      const secret = 'test-auth-state-secret-32-chars';
      const encrypted = encryptJsonValue({ token: 'secret' }, secret) as any;
      encrypted.tag = Buffer.alloc(16, 0).toString('base64');

      expect(() => decryptJsonValue(encrypted, secret)).toThrow();
    });
  });

  describe('Multi-country phone normalization', () => {
    it('normalizes local Ecuador numbers when defaultCountry is EC', () => {
      expect(normalizePhone('0991234567', 'EC')).toBe('593991234567');
    });

    it('normalizes local Venezuela numbers when defaultCountry is VE', () => {
      expect(normalizePhone('04121234567', 'VE')).toBe('584121234567');
    });
  });

  describe('TokenIssuerGuard (timingSafeEqual)', () => {
    it('allows matching issuer key and rejects mismatched or missing keys', () => {
      const guard = new TokenIssuerGuard({
        get: () => 'super-secret-issuer-key',
      } as any);

      const makeCtx = (header?: string) =>
        ({
          switchToHttp: () => ({
            getRequest: () => ({ headers: header ? { 'x-token-issuer-key': header } : {} }),
          }),
        }) as any;

      expect(guard.canActivate(makeCtx('super-secret-issuer-key'))).toBe(true);
      expect(() => guard.canActivate(makeCtx('wrong-key'))).toThrow(UnauthorizedException);
      expect(() => guard.canActivate(makeCtx())).toThrow(UnauthorizedException);
    });
  });

  describe('NotificationsProcessorService reliability', () => {
    const buildProcessor = (jobStatus = JobStatus.QUEUED) => {
      const jobRepo = {
        findOne: jest.fn(async () => ({ companyId: 'c-1', status: jobStatus })),
        update: jest.fn(async () => undefined),
      } as any;
      const channelRepo = {
        findOne: jest.fn(async () => ({ id: 'ch-1', dailySentCount: 1 })),
      } as any;
      const queueService = {
        addJob: jest.fn(async () => ({ id: 'bull-2' })),
        getConnectionOptions: jest.fn(() => ({ host: 'localhost', port: 6379 })),
      } as any;
      const baileysSessionService = {
        sendMessage: jest.fn(async () => undefined),
      } as any;
      const warmupService = {
        canSend: jest.fn(() => true),
        getDailyLimit: jest.fn(() => 25),
        incrementAndCheck: jest.fn(async () => undefined),
      } as any;
      const rateLimiterService = {
        canSendTo: jest.fn(async () => true),
      } as any;
      const recipientCooldownService = {
        getRequiredWaitMs: jest.fn(async () => 0),
        recordSend: jest.fn(async () => undefined),
      } as any;
      const eventEmitter = { emit: jest.fn() } as any;

      const processor = new NotificationsProcessorService(
        channelRepo,
        jobRepo,
        queueService,
        baileysSessionService,
        warmupService,
        rateLimiterService,
        recipientCooldownService,
        eventEmitter,
      );

      return {
        processor,
        jobRepo,
        queueService,
        baileysSessionService,
        rateLimiterService,
        recipientCooldownService,
        eventEmitter,
      };
    };

    const baseJob = (overrides: Record<string, unknown> = {}) =>
      ({
        attemptsMade: 0,
        opts: { attempts: 3 },
        data: {
          jobId: 'j-1',
          channelId: 'ch-1',
          channelType: 'whatsapp',
          recipient: '593991234567',
          message: 'Tu boleto fue confirmado',
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
        },
        ...overrides,
      }) as any;

    it('skips sending when job is already DELIVERED or MANUALLY_SENT (idempotency)', async () => {
      const { processor, baileysSessionService } = buildProcessor(JobStatus.MANUALLY_SENT);
      await processor.processJob(baseJob());
      expect(baileysSessionService.sendMessage).not.toHaveBeenCalled();
    });

    it('checks recipient cooldown BEFORE consuming rate-limiter quota', async () => {
      const { processor, recipientCooldownService, rateLimiterService, queueService } =
        buildProcessor();
      recipientCooldownService.getRequiredWaitMs.mockResolvedValueOnce(600_000);

      await processor.processJob(baseJob());

      expect(rateLimiterService.canSendTo).not.toHaveBeenCalled();
      expect(queueService.addJob).toHaveBeenCalledTimes(1);
    });

    it('only marks FAILED and emits notification.failed on the final BullMQ attempt', async () => {
      const { processor, baileysSessionService, jobRepo, eventEmitter } = buildProcessor();
      baileysSessionService.sendMessage.mockRejectedValue(new Error('Temporary disconnect'));

      // Attempt 1 of 3 -> stays QUEUED, does not emit FAILED
      await expect(processor.processJob(baseJob({ attemptsMade: 0 }))).rejects.toThrow(
        'Temporary disconnect',
      );
      expect(jobRepo.update).toHaveBeenLastCalledWith(
        { id: 'j-1' },
        { status: JobStatus.QUEUED, error: 'Temporary disconnect' },
      );
      expect(eventEmitter.emit).not.toHaveBeenCalledWith('notification.failed', expect.anything());

      // Attempt 3 of 3 -> marks FAILED and emits notification.failed
      await expect(processor.processJob(baseJob({ attemptsMade: 2 }))).rejects.toThrow(
        'Temporary disconnect',
      );
      expect(jobRepo.update).toHaveBeenLastCalledWith(
        { id: 'j-1' },
        { status: JobStatus.FAILED, error: 'Temporary disconnect' },
      );
      expect(eventEmitter.emit).toHaveBeenCalledWith(
        'notification.failed',
        expect.objectContaining({ jobId: 'j-1', reason: 'CHANNEL_DISCONNECTED' }),
      );
    });
  });
});
