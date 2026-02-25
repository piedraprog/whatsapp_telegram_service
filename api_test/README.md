# Test API — WhatsApp Notification Service

Página sencilla para probar toda la API del servicio (REST + WebSocket).

## Cómo usar

1. Arranca el servicio: `npm run start:dev` (o el puerto que uses).
2. Abre `index.html` en el navegador:
   - Opción A: Servir la carpeta, ej. `npx serve api_test` y abrir `http://localhost:3000` (o el puerto que indique).
   - Opción B: Abrir el archivo directamente (`file:///.../api_test/index.html`). Si la API está en otro origen, puede haber CORS; en ese caso sirve la carpeta.
3. **Base URL**: por defecto `http://localhost:3000`. Cámbialo si tu API corre en otro host/puerto.
4. **Obtener token**: escribe un `projectName` que sea un **UUID v4 válido** (por defecto la página usa `00000000-0000-4000-a000-000000000001`). Pulsa "Obtener token"; el JWT se rellena y se usa en el resto de peticiones. El `projectName` se usa como `companyId` en la BD.
5. **Canales**: crea un canal (WhatsApp o Telegram). Al crearlo se rellenan los IDs en Notificaciones, Logs, Telegram y WebSocket.
6. **WebSocket**: "Conectar WS" usa el token actual; luego "Subscribe" con el Channel ID para recibir eventos (QR, status, notification.delivered/failed, etc.).
7. **Notificaciones**: encola un mensaje; el Job ID se rellena para poder consultar "Ver estado del job".
8. **Logs** y **Telegram (link de activación)** usan el mismo token y Channel ID.

## Flujo de prueba típico (WhatsApp)

1. **Obtener token**: Project name debe ser un UUID (por defecto la página usa uno). Pulsa "Obtener token".
2. **Crear canal**: Tipo WhatsApp, opcional Display name. Pulsa "Crear canal". La API crea el canal en la BD y **devuelve el Channel ID** en la respuesta; la página rellena automáticamente todos los campos "Channel ID" (incluido el de WebSocket).
3. **Conectar WebSocket**: Pulsa "Conectar WS".
4. **Subscribe**: Con el Channel ID ya rellenado, pulsa "Subscribe" para recibir eventos de ese canal.
5. **QR**: El servidor envía el QR por el evento `channel.qr`. La página lo muestra en la caja "QR para escanear" (arriba). Escanéalo con WhatsApp → Dispositivos vinculados.
6. Cuando llegue `channel.status` con `CONNECTED`, ya puedes encolar notificaciones (sección 3) con el Channel ID y el número destino.
7. Ver en el log los eventos `notification.delivered` o `notification.failed` y opcionalmente "Ver estado del job".

**Resumen**: El **Channel ID lo genera el backend** al crear el canal; no hay que crearlo ni ponerlo a mano. El **QR se obtiene por WebSocket** después de Subscribe al canal.
