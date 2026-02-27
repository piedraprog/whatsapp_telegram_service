# Test API — WhatsApp Notification Service

Página sencilla para probar toda la API del servicio (REST + WebSocket).

## Cómo usar

1. Arranca el servicio: `bun run start:dev` (o el puerto que uses).
2. Abre `index.html` en el navegador:
   - Opción A: Servir la carpeta, ej. `npx serve api_test` y abrir la URL que indique.
   - Opción B: Abrir el archivo directamente (`file:///.../api_test/index.html`). Si la API está en otro origen, puede haber CORS; en ese caso sirve la carpeta.
3. **Base URL**: por defecto `http://localhost:3500`. Cámbialo si tu API corre en otro host/puerto.
4. **Token (un token por proyecto)**:
   - **Token Issuer Secret**: el valor de `TOKEN_ISSUER_SECRET` de tu `.env`. Solo quien conozca este secreto puede pedir un token (protege POST /auth).
   - **Project name**: nombre del proyecto/backend (string, ej. `rifaexpress-backend`, `seltly-backend`). Solo identificador legible.
   - **Company ID**: UUID de la empresa/tenant (ej. `00000000-0000-4000-a000-000000000001`). Se usa como `companyId` en canales, notificaciones y multitenancy; al crear un canal siempre se usa este UUID.
   - Pulsa "Obtener token". El JWT se rellena en "Token (Bearer)" y se usa en **todas** las peticiones. No se genera por canal ni por acción.
5. **Canales**: crea un canal (WhatsApp o Telegram). Al crearlo se rellenan los IDs en Notificaciones, Logs, Telegram y WebSocket.
6. **WebSocket**: "Conectar WS" usa el token actual; luego "Subscribe" con el Channel ID para recibir eventos (QR, status, notification.delivered/failed, etc.).
7. **Notificaciones**: encola un mensaje; el Job ID se rellena para consultar "Ver estado del job".
8. **Logs** y **Telegram (link de activación)** usan el mismo token y Channel ID.

## Flujo de prueba típico (WhatsApp)

1. **Obtener token (una vez por proyecto)**: Pega tu **Token Issuer Secret** (TOKEN_ISSUER_SECRET del .env), deja o cambia el **Project name** (UUID). Pulsa "Obtener token". Ese Bearer token se usa en todo lo demás; no hace falta pedir otro por canal.
2. **Crear canal**: Tipo WhatsApp, opcional Display name. Pulsa "Crear canal". La API devuelve el **Channel ID**; la página rellena automáticamente los campos "Channel ID".
3. **Conectar WebSocket**: Pulsa "Conectar WS" (usa el mismo token).
4. **Subscribe**: Con el Channel ID ya rellenado, pulsa "Subscribe" para recibir eventos de ese canal.
5. **QR**: El servidor avisa por `channel.qr_available`; la página pide el QR por GET y lo muestra. Escanéalo con WhatsApp → Dispositivos vinculados.
6. Cuando llegue `channel.status` con `CONNECTED`, encola notificaciones (sección 3) con el Channel ID y el número destino.
7. Revisa en el log los eventos `notification.delivered` o `notification.failed` y "Ver estado del job".

**Resumen**: **Un token por proyecto** (se obtiene con Token Issuer Secret en POST /auth). El **Channel ID** lo genera la API al crear el canal. El **QR** se obtiene por GET cuando el WS avisa con `channel.qr_available`.
