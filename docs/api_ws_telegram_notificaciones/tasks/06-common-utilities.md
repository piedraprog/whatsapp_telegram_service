# Tarea 06: Common Utilities

> **Fase:** 1 — Foundation
> **Depende de:** Tarea 01
> **Proyecto:** `whatsapp-notification-api/`

## Objetivo

Crear utilidades compartidas: normalización de teléfonos E.164 y resolución de spintax.

## Archivos a Crear

| Archivo                         | Propósito                                             |
| ------------------------------- | ----------------------------------------------------- |
| `src/common/phone.util.ts`      | Normalización de números a formato E.164 sin `+`      |
| `src/common/spintax.util.ts`    | Resolución de plantillas con variantes aleatorias     |
| `src/common/encryption.util.ts` | Cifrado/descifrado AES-256 para bot_token de Telegram |

## Instrucciones

### 1. `phone.util.ts`

```typescript
import { parsePhoneNumber, isValidPhoneNumber } from "libphonenumber-js";
import { BadRequestException } from "@nestjs/common";

export function normalizePhone(raw: string, defaultCountry = "AR"): string {
  if (!isValidPhoneNumber(raw, defaultCountry)) {
    throw new BadRequestException(`Número de teléfono inválido: ${raw}`);
  }
  const parsed = parsePhoneNumber(raw, defaultCountry);
  return parsed.format("E.164").replace("+", ""); // → '5491112345678'
}
```

**Nota:** `defaultCountry` puede ser parametrizable por canal en el futuro. Por ahora, default `'AR'`.

### 2. `spintax.util.ts`

Resuelve sintaxis `{opción1|opción2|opción3}` eligiendo una variante aleatoria:

```typescript
export function resolveSpintax(text: string): string {
  return text.replace(/\{([^}]+)\}/g, (_, options) => {
    const choices = options.split("|");
    return choices[Math.floor(Math.random() * choices.length)];
  });
}
```

**⚠️ El spintax se resuelve al momento del ENVÍO (en el processor), NO al encolar.** Esto garantiza que cada destinatario reciba una variante diferente del mismo template.

### 3. `encryption.util.ts`

Para cifrar `bot_token` de Telegram en la base de datos:

```typescript
import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

const ALGORITHM = "aes-256-cbc";

export function encrypt(text: string, encryptionKey: string): string {
  const iv = randomBytes(16);
  const cipher = createCipheriv(
    ALGORITHM,
    Buffer.from(encryptionKey, "hex"),
    iv,
  );
  let encrypted = cipher.update(text, "utf8", "hex");
  encrypted += cipher.final("hex");
  return iv.toString("hex") + ":" + encrypted;
}

export function decrypt(encryptedText: string, encryptionKey: string): string {
  const [ivHex, encrypted] = encryptedText.split(":");
  const iv = Buffer.from(ivHex, "hex");
  const decipher = createDecipheriv(
    ALGORITHM,
    Buffer.from(encryptionKey, "hex"),
    iv,
  );
  let decrypted = decipher.update(encrypted, "hex", "utf8");
  decrypted += decipher.final("utf8");
  return decrypted;
}
```

## Criterios de Aceptación

- [ ] `normalizePhone('11-1234-5678')` → `'5491112345678'` (con default AR)
- [ ] `normalizePhone('invalid')` → lanza `BadRequestException`
- [ ] `resolveSpintax('Hola {amigo|compa}')` → `'Hola amigo'` o `'Hola compa'`
- [ ] `resolveSpintax('Sin spintax')` → `'Sin spintax'` (sin cambios)
- [ ] `decrypt(encrypt('secret', key), key)` → `'secret'`
