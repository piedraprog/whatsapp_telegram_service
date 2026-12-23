import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';

const ENCRYPTION_MARKER = 'aes-256-gcm-v1';

interface EncryptedEnvelope {
  __enc: typeof ENCRYPTION_MARKER;
  iv: string;
  tag: string;
  data: string;
}

function deriveKey(rawSecret?: string): Buffer | null {
  const secret = (rawSecret ?? process.env.AUTH_STATE_ENCRYPTION_KEY ?? '').trim();
  if (!secret) {
    return null;
  }
  return createHash('sha256').update(secret, 'utf8').digest();
}

export function isEncryptedEnvelope(value: unknown): value is EncryptedEnvelope {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    (value as Record<string, unknown>).__enc === ENCRYPTION_MARKER &&
    typeof (value as Record<string, unknown>).iv === 'string' &&
    typeof (value as Record<string, unknown>).tag === 'string' &&
    typeof (value as Record<string, unknown>).data === 'string'
  );
}

/**
 * Cifra un objeto JSON usando AES-256-GCM si AUTH_STATE_ENCRYPTION_KEY está definida.
 * Si no hay clave configurada, devuelve el objeto tal cual para mantener compatibilidad en dev.
 */
export function encryptJsonValue(
  plainObject: Record<string, unknown>,
  rawSecret?: string,
): Record<string, unknown> {
  const key = deriveKey(rawSecret);
  if (!key) {
    return plainObject;
  }

  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const serialized = JSON.stringify(plainObject);
  const encrypted = Buffer.concat([cipher.update(serialized, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    __enc: ENCRYPTION_MARKER,
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    data: encrypted.toString('base64'),
  };
}

/**
 * Descifra un sobre AES-256-GCM o devuelve filas JSONB planas heredadas sin romper sesiones previas.
 */
export function decryptJsonValue(
  stored: Record<string, unknown>,
  rawSecret?: string,
): Record<string, unknown> {
  if (!isEncryptedEnvelope(stored)) {
    return stored;
  }

  const key = deriveKey(rawSecret);
  if (!key) {
    throw new Error(
      'AUTH_STATE_ENCRYPTION_KEY is required to decrypt stored Baileys auth state rows.',
    );
  }

  const iv = Buffer.from(stored.iv, 'base64');
  const tag = Buffer.from(stored.tag, 'base64');
  const data = Buffer.from(stored.data, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  return JSON.parse(plain) as Record<string, unknown>;
}
