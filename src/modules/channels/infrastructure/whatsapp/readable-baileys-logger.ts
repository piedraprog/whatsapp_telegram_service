/**
 * Logger con salida legible en consola para Baileys (reemplaza el pino por defecto que imprime JSON en una línea).
 * Compatible con la interfaz que makeWASocket espera (level, child, trace, debug, info, warn, error).
 */

const LEVELS = ['trace', 'debug', 'info', 'warn', 'error'] as const;
type LevelName = (typeof LEVELS)[number];

const LEVEL_COLORS: Record<LevelName, string> = {
  trace: '\x1b[90m', // gray
  debug: '\x1b[36m', // cyan
  info: '\x1b[32m', // green
  warn: '\x1b[33m', // yellow
  error: '\x1b[31m', // red
};
const RESET = '\x1b[0m';

function formatTime(): string {
  return new Date().toISOString();
}

function formatPayload(obj: unknown): string {
  if (obj == null) return '';
  try {
    return '\n' + JSON.stringify(obj, null, 2);
  } catch {
    return String(obj);
  }
}

function log(
  level: LevelName,
  bindings: Record<string, unknown>,
  msgOrObj: unknown,
  msg?: string,
): void {
  const time = formatTime();
  const prefix = bindings.class ? `[${bindings.class}]` : '[baileys]';
  const color = LEVEL_COLORS[level];
  const levelStr = level.toUpperCase().padEnd(5);

  let text: string;
  let extra = '';
  if (typeof msgOrObj === 'object' && msgOrObj !== null && typeof msg === 'string') {
    extra = formatPayload(msgOrObj);
    text = msg;
  } else if (typeof msgOrObj === 'string') {
    text = msgOrObj;
  } else {
    text = '';
    extra = formatPayload(msgOrObj);
  }

  const line = `${color}[${time}] ${levelStr} ${prefix} ${text}${extra}${RESET}`;
  const out = level === 'error' || level === 'warn' ? 'stderr' : 'stdout';
  process[out].write(line + '\n');
}

function createReadableLogger(bindings: Record<string, unknown> = {}): PinoLikeLogger {
  const levelIndex = LEVELS.indexOf((process.env.BAILEYS_LOG_LEVEL as LevelName) || 'info');
  const minLevel = levelIndex >= 0 ? levelIndex : 2; // default info

  const logger: PinoLikeLogger = {
    level: LEVELS[minLevel],
    child(newBindings: Record<string, unknown>) {
      return createReadableLogger({ ...bindings, ...newBindings });
    },
    trace(msgOrObj: unknown, msg?: string) {
      if (minLevel <= 0) log('trace', bindings, msgOrObj, msg);
    },
    debug(msgOrObj: unknown, msg?: string) {
      if (minLevel <= 1) log('debug', bindings, msgOrObj, msg);
    },
    info(msgOrObj: unknown, msg?: string) {
      if (minLevel <= 2) log('info', bindings, msgOrObj, msg);
    },
    warn(msgOrObj: unknown, msg?: string) {
      if (minLevel <= 3) log('warn', bindings, msgOrObj, msg);
    },
    error(msgOrObj: unknown, msg?: string) {
      if (minLevel <= 4) log('error', bindings, msgOrObj, msg);
    },
    fatal(msgOrObj: unknown, msg?: string) {
      log('error', bindings, msgOrObj, msg);
    },
    silent() {
      // no-op
    },
  };
  return logger;
}

/** Interfaz compatible con el logger que Baileys (pino) usa */
export interface PinoLikeLogger {
  level: string;
  child(bindings: Record<string, unknown>): PinoLikeLogger;
  trace(msgOrObj: unknown, msg?: string): void;
  debug(msgOrObj: unknown, msg?: string): void;
  info(msgOrObj: unknown, msg?: string): void;
  warn(msgOrObj: unknown, msg?: string): void;
  error(msgOrObj: unknown, msg?: string): void;
  fatal(msgOrObj: unknown, msg?: string): void;
  silent(msgOrObj: unknown, msg?: string): void;
}

/**
 * Crea un logger con salida legible para usar en makeWASocket.
 * Usar en desarrollo para no tener líneas JSON apelmazadas.
 */
export function createReadableBaileysLogger(): PinoLikeLogger {
  return createReadableLogger({ class: 'baileys' });
}
