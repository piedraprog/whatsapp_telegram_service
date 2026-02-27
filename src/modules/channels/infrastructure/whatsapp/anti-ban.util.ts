import type { WASocket } from '@whiskeysockets/baileys';

/**
 * Calcula un delay aleatorio entre min y max milisegundos.
 * Para WhatsApp, usar rangos de 3-8 segundos entre mensajes normales
 * y 8-15 segundos entre mensajes a números nuevos.
 */
export function randomDelay(minMs: number, maxMs: number): number {
  return Math.floor(Math.random() * (maxMs - minMs + 1)) + minMs;
}

/**
 * Envía indicador de "typing" (presenceUpdate) por una duración aleatoria
 * antes de enviar el mensaje real.
 */
export async function simulateTyping(
  socket: WASocket,
  recipientJid: string,
  durationMs?: number,
): Promise<void> {
  const typeDuration = durationMs ?? randomDelay(1500, 4000);
  await socket.presenceSubscribe(recipientJid);
  await socket.sendPresenceUpdate('composing', recipientJid);
  await new Promise((resolve) => setTimeout(resolve, typeDuration));
  await socket.sendPresenceUpdate('paused', recipientJid);
}
