# Bruno — WhatsApp Notification API

Colección para probar los endpoints de la API con [Bruno](https://www.usebruno.com/).

## Cómo usar

1. Abre Bruno y **Open Collection** → selecciona la carpeta `bruno` de este proyecto.
2. Elige el entorno **Local** (dropdown arriba a la derecha). En **environments/Local** configura:
   - `base_url`: `http://localhost:3000` (o el puerto de tu .env).
   - `token_issuer_key`: valor de `TOKEN_ISSUER_SECRET` de tu `.env` (solo para Generate Token).
   - `company_id`: UUID v4 de tu empresa/tenant (debe coincidir con el que uses en el token).
3. **Generar token:** en **Auth > Generate Token** ejecuta el request. El body debe llevar `projectName` y `companyId`. El JWT se guarda en `api_key`.
4. Los requests protegidos usan `Authorization: Bearer {{api_key}}`. Tras **Create Channel** y **Send Notification** se guardan `channel_id` y `job_id` para el resto de requests.

## Estructura de la colección

| Carpeta          | Requests |
|------------------|----------|
| **App**          | WS Info (público) |
| **Auth**         | Generate Token (header X-Token-Issuer-Key + body projectName, companyId) |
| **Channels**     | Create Channel, List Channels, Get QR, Request Pairing Code, Get Status, Get Contingency Links, Reconnect, Unpair, Delete Channel |
| **Notifications** | Send Notification, Get Job Status, Mark Manually Sent |
| **Health**       | Health Check (público) |
| **Protected Example** | GET / con Bearer (ejemplo) |

## Autenticación

- **Públicos (sin Bearer):** Health Check, WS Info, Generate Token (este último requiere **X-Token-Issuer-Key** con el valor de `TOKEN_ISSUER_SECRET`).
- **Protegidos:** el resto usan **Authorization: Bearer {{api_key}}**. El token se obtiene con **Auth > Generate Token**; debe incluir en el body `companyId` (UUID) para que los endpoints usen ese `sub` como companyId.

## Variables de entorno (Local)

- `base_url`: URL base de la API (por defecto 3000).
- `api_key`: JWT (se rellena al ejecutar Generate Token).
- `token_issuer_key`: secreto para poder llamar a POST /auth.
- `company_id`: UUID de la empresa (usado en Generate Token y en lógica multitenancy).
- `channel_id`: UUID del canal (se rellena al crear un canal).
- `job_id`: UUID del job de notificación (se rellena al enviar una notificación).

## Añadir endpoints

Crea un nuevo `.bru` en la carpeta que corresponda, usa `{{base_url}}` y, si es protegido, auth Bearer con `{{api_key}}`.
