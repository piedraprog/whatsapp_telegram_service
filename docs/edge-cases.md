# Edge cases y consideraciones al usar el servicio

Este documento describe situaciones límite que pueden afectar el comportamiento de la API y cómo actuar o qué esperar en cada caso.

---

## 1. Cola y desconexión del canal

### 1.1 Hay mensajes en cola y el canal (WhatsApp) se desconecta

**Qué pasa:** El canal pasa a `DISCONNECTED` (por ejemplo red inestable, cierre de sesión en el teléfono, o reinicio del servicio). Los jobs **ya encolados** siguen en Redis y el worker del canal sigue activo.

**Comportamiento:**

- Cuando el worker intenta procesar un job, llama a `sendMessage`. Si el canal no está conectado, la API lanza `ServiceUnavailableException` ("Canal no disponible o no conectado").
- El job se marca como **FAILED** y se emite `notification.failed` con razón `CHANNEL_DISCONNECTED` (si el mensaje de error contiene "disconnect" o "no disponible").
- **No hay reintento automático** por parte del worker para ese mismo job: el job queda en estado FAILED. BullMQ puede tener reintentos configurados a nivel de cola; si los hay, el job se reintentará más tarde. Si en ese momento el canal ya reconectó, podría enviarse.

**Recomendación para tu backend:**

- Suscríbete por WebSocket a `channel.status` (o consulta `GET /channels/:id/status` de forma periódica). Si recibes `DISCONNECTED`, informa al usuario o deja de encolar notificaciones hasta que vuelva a `CONNECTED`.
- Para jobs que fallaron por desconexión: escucha `notification.failed` (por WS o por tu propio polling a `GET /notifications/:jobId/status`) y decide si reencolar (nuevo `POST /notifications`) cuando el canal esté de nuevo conectado.
- Los **nuevos** jobs que encoles mientras el canal está desconectado tienen TTL más corto (4 h por defecto) y `expiresAt` se calcula en el momento de encolar. Si el canal sigue desconectado cuando el worker los procese, fallarán igual.

### 1.2 El WebSocket de tu backend se desconecta pero la API sigue viva

**Qué pasa:** Tu cliente (navegador o backend) pierde la conexión al WebSocket (`/ws`). La API, la cola y los workers **siguen funcionando con normalidad**.

**Comportamiento:**

- Los jobs se siguen procesando.
- Dejas de recibir eventos en tiempo real (`channel.qr_available`, `channel.status`, `notification.delivered`, etc.) hasta que vuelvas a conectar y a hacer `subscribe` al `channelId`.

**Recomendación:**

- Reconectar el WebSocket y volver a emitir `subscribe` con el `channelId` cuando recuperes conexión.
- No confíes solo en el WS para saber si un mensaje se envió: puedes consultar `GET /notifications/:jobId/status` cuando necesites confirmación.

---

## 2. Expiración de jobs

### 2.1 El job se procesa después de su `expiresAt`

**Qué pasa:** El TTL del job se calcula al encolar (24 h si el canal está CONNECTED, 4 h si está DISCONNECTED, o el `customTtlMs` que envíes). Si el worker procesa el job **después** de esa fecha, no envía el mensaje.

**Comportamiento:**

- El worker comprueba `new Date() > new Date(data.expiresAt)` al inicio de `processJob`.
- Si está expirado: el job se actualiza a estado **EXPIRED**, se emite `notification.failed` con razón `EXPIRED`, y el worker termina sin llamar a Baileys.

**Recomendación:**

- Si encolas muchos mensajes con el canal desconectado, ten en cuenta que solo tienen 4 h de ventana por defecto. Usa `customTtlMs` en `POST /notifications` si necesitas una ventana distinta, o evita encolar en masa hasta que el canal esté conectado.

### 2.2 Encolas con el canal desconectado

**Qué pasa:** El estado del canal en ese momento es `DISCONNECTED`. El servicio calcula `expiresAt` con el TTL corto (4 h).

**Comportamiento:**

- El job se encola y se guarda en BD con ese `expiresAt`.
- Si el canal reconecta antes de que se procese el job, el worker podrá enviar el mensaje (si no ha expirado). Si el canal sigue desconectado cuando toque procesarlo, fallará con "Canal no disponible o no conectado" y el job pasará a FAILED.

---

## 3. Reconexión automática del canal

### 3.1 Límite de intentos de reconexión

**Qué pasa:** Tras una desconexión, la API intenta reconectar automáticamente (con backoff: 2 s, 4 s, 8 s, 16 s, 32 s). Tras **5 intentos** fallidos, deja de reintentar y elimina el canal del registro en memoria (el socket ya no existe).

**Comportamiento:**

- El canal en BD puede seguir en estado `DISCONNECTED`.
- Los jobs de ese canal que se procesen a partir de ese momento fallarán con "Canal no disponible o no conectado".
- Para volver a usar el canal hay que llamar a **POST /channels/:id/reconnect** (reintenta crear el socket y conectar de nuevo) o que el usuario vuelva a escanear el QR si las credenciales se invalidaron.

**Recomendación:**

- Monitorizar `channel.status` (WS o polling). Si el canal lleva mucho tiempo en DISCONNECTED, intentar **POST /channels/:id/reconnect** o guiar al usuario para re-vincular el dispositivo.

### 3.2 El usuario cierra sesión del dispositivo en WhatsApp (logout)

**Qué pasa:** En el teléfono, el usuario desvincula el dispositivo. Baileys recibe un cierre con código "logged out".

**Comportamiento:**

- La API borra el auth state del canal en PostgreSQL y elimina el socket del registro.
- El worker del canal sigue existiendo, pero `sendMessage` fallará porque no hay sesión.
- Para usar de nuevo ese canal hay que **volver a vincular**: obtener un nuevo QR (GET /channels/:id/qr) o código de vinculación y que el usuario lo escanee o introduzca.

**Recomendación:**

- Tras logout, considerar el canal como "no usable" hasta que el usuario vuelva a vincular. Opcionalmente ocultar o deshabilitar el canal en tu UI hasta que haya un nuevo QR o pairing.

### 3.3 Sesión eliminada en el teléfono pero el canal sigue registrado (Reconnect da error)

**Qué pasa:** El canal está registrado y en estado `DISCONNECTED`. En el teléfono el usuario eliminó la sesión/dispositivo por error (o la sesión se invalidó). Al pulsar "Reconectar" en tu frontend (POST /channels/:id/reconnect), la reconexión falla porque Baileys no puede reutilizar las credenciales guardadas (la sesión ya no existe en WhatsApp). Si no se hace nada, al intentar obtener un QR nuevo (GET /channels/:id/qr) no hay QR disponible porque el sistema sigue intentando usar la sesión antigua.

**Comportamiento del sistema:**

- Tras varios intentos fallidos de reconexión automática (o un cierre con código no reconectable), la API **borra la información de sesión (auth state)** de ese canal en PostgreSQL. **No se borra el canal** (sigue existiendo el registro del canal y su cola).
- A partir de ese momento, la siguiente vez que se llame a **POST /channels/:id/reconnect**, el servicio inicia una sesión sin credenciales previas y Baileys emite un **nuevo QR**. El usuario puede obtenerlo con GET /channels/:id/qr o vía WebSocket (`channel.qr_available`).
- También se borra la sesión cuando el cierre de conexión es "no reconectable" (p. ej. sesión inválida) en el primer intento, no solo tras agotar reintentos.

**Recomendación para el frontend:**

- Si el usuario ve el canal en `DISCONNECTED` y al pulsar "Reconectar" la operación devuelve éxito pero el canal no pasa a `CONNECTED` (o recibe por WebSocket `channel.status` con `DISCONNECTED` de nuevo), asumir que la sesión no pudo revalidarse.
- Mostrar un mensaje del tipo: "No se pudo reconectar. Es posible que hayas eliminado el dispositivo en WhatsApp. Vuelve a pulsar **Reconectar** para generar un nuevo código QR y vincular de nuevo."
- Tras un segundo **POST /channels/:id/reconnect**, el backend habrá borrado la sesión antigua (si aplicó el caso anterior) y generará un QR nuevo; entonces GET /channels/:id/qr (o el evento `channel.qr_available`) tendrá un QR válido para escanear.
- Opcionalmente, ofrecer también **POST /channels/:id/unpair** como acción explícita "Desvincular y mostrar QR nuevo" para que el usuario no dependa de esperar a que falle la reconexión.

---

## 4. Rate limits y cooldown

### 4.1 Límite de 2 mensajes por destinatario por día

**Qué pasa:** El servicio aplica un tope de 2 mensajes por (canal + destinatario) por día (ventana 24 h en Redis).

**Comportamiento:**

- Si intentas enviar un tercer mensaje al mismo número el mismo día, el job se marca **FAILED** con motivo "Rate limit: máximo 2 mensajes por destinatario por día" y razón `RATE_LIMITED`.
- Se emite `notification.failed` y también `channel.limit_reached` con `limitType: 'meta_policy'`.

**Recomendación:**

- Diseña flujos que no dependan de más de 2 notificaciones por número por día por canal, o comunica al usuario que hay un límite. No reencoles el mismo mensaje en bucle si falla por rate limit.

### 4.2 Cooldown entre mensajes al mismo número

**Qué pasa:** Para repartir en el tiempo los envíos al mismo número (y reducir riesgo de detección como bot), el servicio aplica un retraso entre envíos: 3–5 min tras el primero, y el doble por cada envío adicional en la misma ventana de 1 h (con tope de 30 min).

**Comportamiento:**

- Si el worker ve que hay que esperar, **reencola el mismo job** con un `delay` (BullMQ) y deja el job en estado QUEUED. No marca FAILED.
- El job se ejecutará más tarde; puede que el orden de entrega no coincida con el orden en que encolaste (un mensaje encolado después puede enviarse antes si no le toca cooldown).

**Recomendación:**

- Si necesitas orden estricto para un mismo destinatario, encola con la suficiente separación en el tiempo o asume que el orden puede variar por el cooldown.

### 4.3 Límite de warm-up (mensajes por día del canal)

**Qué pasa:** Los canales tienen un límite diario de mensajes (warm-up). Si el canal lo alcanza, el worker no envía y **reencola** el job con delay de 1 hora.

**Comportamiento:**

- El job no se marca FAILED; vuelve a la cola con `delay: 60 * 60 * 1000` y el estado del job en BD se deja en QUEUED.
- Se emite `channel.limit_reached` con `limitType: 'warmup'`.

**Recomendación:**

- Escucha `channel.limit_reached` para avisar o dejar de encolar hasta el día siguiente si tu lógica lo requiere.

---

## 5. Eliminación del canal

### 5.1 Eliminas el canal mientras hay jobs en cola

**Qué pasa:** Llamas a **DELETE /channels/:id**. La API hace `removeWorker(channelId)`, destruye la sesión Baileys y borra el canal de la BD.

**Comportamiento:**

- El **worker** de ese canal se cierra: ya no hay proceso consumiendo la cola `notifications-{channelId}`.
- Los jobs que estaban en esa cola **quedan en Redis** sin ser procesados (cola huérfana). No se borran automáticamente.
- En BD, el canal desaparece; los jobs que referencian ese `channelId` pueden seguir existiendo en la tabla de jobs (depende de si hay FK con ON DELETE). Si tu backend consulta `GET /notifications/:jobId/status`, el job puede seguir apareciendo pero nunca pasará a DELIVERED.

**Recomendación:**

- Evitar eliminar el canal si sabes que hay muchos jobs pendientes, o asumir que esos jobs no se enviarán. Opcionalmente, antes de borrar el canal, dejar de encolar y esperar a que la cola se vacíe (o implementar en el futuro un drenado de cola al eliminar).

### 5.2 Creas un canal con el mismo nombre/empresa tras borrar otro

**Qué pasa:** Es un canal nuevo; tiene un **nuevo UUID**. La cola en Redis es por `channelId`, así que la cola vieja (del canal borrado) sigue existiendo en Redis con sus jobs sin consumir; el nuevo canal tiene una cola nueva y vacía.

**Comportamiento:** Sin conflicto; solo ten presente que la cola antigua sigue en Redis si no se limpia por TTL o por configuración de BullMQ.

---

## 6. Autenticación y token

### 6.1 Token expirado o inválido

**Qué pasa:** El JWT tiene caducidad (depende de cómo esté configurado en la API). Si envías un token expirado o inválido en `Authorization: Bearer`, las peticiones devuelven **401 Unauthorized**.

**Comportamiento:**

- POST /auth no usa Bearer; usa `X-Token-Issuer-Key`. El resto de endpoints requieren Bearer válido.
- Si tu backend guarda el token en env y no lo renueva, tras una expiración todas las llamadas fallarán.

**Recomendación:**

- Renovar el token (volver a llamar a POST /auth) antes de que expire, o manejar 401 en tu cliente y entonces pedir un nuevo token y reintentar.

### 6.2 CompanyId distinto al del token

**Qué pasa:** El JWT incluye `sub` = companyId. Si intentas crear un canal o acceder a un canal de otra empresa, la API devuelve **403 Forbidden** ("El canal no pertenece al proyecto").

**Comportamiento:** No podrás listar, usar ni eliminar canales de otro companyId con ese token.

**Recomendación:** Usar siempre el mismo companyId en POST /auth que el que corresponde a los canales que gestionas.

---

## 7. Idempotencia y duplicados

### 7.1 Envías dos veces la misma notificación (doble clic o reintento)

**Qué pasa:** No hay idempotency key en **POST /notifications**. Cada petición genera un **nuevo job** con un nuevo `jobId`.

**Comportamiento:**

- El destinatario puede recibir el mensaje dos veces (salvo que el rate limit o el cooldown impidan el segundo envío).
- Tienes dos jobIds distintos para la misma acción.

**Recomendación:**

- En tu backend, si es crítico no duplicar (p. ej. "código de verificación"), genera un idempotency key por acción y guarda en tu BD que ya encolaste para esa clave; no vuelvas a llamar a POST /notifications para la misma clave. O deshabilita doble envío en la UI (botón deshabilitado tras enviar).

---

## 8. Orden de los mensajes

### 8.1 Mismo destinatario, varios mensajes encolados seguidos

**Qué pasa:** Hay un solo worker por canal con concurrencia 1, pero el **cooldown** puede reencolar un job con delay. Eso hace que un mensaje encolado después se procese antes (si al primero le toca esperar 3–5 min y al segundo no).

**Comportamiento:** El orden de **entrega** puede no coincidir con el orden de **encolado**.

**Recomendación:** Si el orden es importante para el mismo número, espacia los envíos o asume que el cooldown puede alterar el orden.

---

## 9. Infraestructura (Redis, PostgreSQL)

### 9.1 Redis no disponible

**Qué pasa:** Al encolar (POST /notifications), la API llama a BullMQ para añadir el job. Si Redis está caído, esa operación falla.

**Comportamiento:** La petición devuelve error (5xx o excepción no controlada según el manejo). El job **no** se guarda en la cola; puede que sí se haya creado el registro en PostgreSQL (depende del orden de las operaciones en el código). Revisar el flujo en NotificationsService: primero guarda el job en BD y luego addJob; si addJob falla, el job queda en BD pero no en la cola (inconsistencia posible).

**Recomendación:** Monitorizar Redis; si la encolada falla, el cliente puede reintentar POST /notifications (asumiendo posible duplicado si el job sí se guardó en BD).

### 9.2 PostgreSQL no disponible

**Qué pasa:** Crear canal, guardar job, actualizar estado del canal, etc., fallan.

**Comportamiento:** Las peticiones que requieran escritura o lectura en BD devolverán error. Los workers que ya tengan jobs en memoria pueden seguir intentando procesar; al actualizar el job en BD fallará.

**Recomendación:** Alta disponibilidad o réplicas para la BD según tu entorno; reintentos con backoff en el cliente para operaciones críticas.

---

## 10. WhatsApp / Baileys

### 10.1 "No session record" o errores de sesión tras reconectar

**Qué pasa:** Tras una reconexión del canal, Baileys/libsignal puede no tener la sesión Signal para cierto destinatario (común con identificadores LID). Al intentar enviar, falla con "No session record" o similar.

**Comportamiento:** El job falla con ese error y se marca FAILED. Se emite `notification.failed`.

**Recomendación:** Usar como destinatario el **número de teléfono con código de país** (ej. `584125501208`) en lugar de identificadores LID cuando sea posible. Si el error persiste, el usuario puede tener que re-vincular el dispositivo (nuevo QR).

### 10.2 Número no existe en WhatsApp o no acepta mensajes

**Qué pasa:** WhatsApp puede devolver un error al enviar (número no registrado, usuario bloqueó, etc.). Baileys propagará el error.

**Comportamiento:** El worker captura la excepción, marca el job como FAILED con el mensaje de error y emite `notification.failed` con razón `SEND_ERROR`.

**Recomendación:** Revisar el mensaje en `notification.failed` o en GET /notifications/:jobId/status para distinguir errores de destino (número inválido, bloqueado) y no reintentar ciegamente.

### 10.3 "Connection Failure" al generar QR o registrar (not logged in, attempting registration)

**Qué pasa:** Los servidores de WhatsApp dejaron de aceptar la plataforma WEB (valor 14) en el handshake de nuevos dispositivos y exigen MACOS (valor 24). Con Baileys sin parche, al intentar vincular (QR o código de vinculación) la conexión se establece, aparece "not logged in, attempting registration..." y enseguida "connection errored" / "Connection Failure" (p. ej. en `noise-handler.js` / `decodeFrame`). No se llega a mostrar QR y el canal queda en bucle de fallos.

**Comportamiento en este proyecto:** Se aplica un **parche** a `@whiskeysockets/baileys` (carpeta `patches/`) que cambia la plataforma de WEB a MACOS en el payload de registro, de forma que el handshake sea aceptado y se pueda generar el QR con normalidad. Tras `bun install` (o `npm install`), el script `postinstall` ejecuta `patch-package` y aplica el parche automáticamente.

**Recomendación:** Si tras actualizar dependencias vuelves a ver "Connection Failure" al vincular, comprueba que existe el archivo `patches/@whiskeysockets+baileys+6.17.16.patch` y que `package.json` tiene el script `postinstall: "patch-package"` y la devDependency `patch-package`. Cuando Baileys publique una versión que incluya el fix oficial (p. ej. [PR #2365](https://github.com/WhiskeySockets/Baileys/pull/2365)), se podrá quitar el parche y actualizar la versión de Baileys.

---

## 11. Resumen rápido

| Situación | Comportamiento típico | Acción recomendada |
|-----------|------------------------|---------------------|
| Sesión eliminada en el teléfono; Reconnect falla | API borra auth del canal; siguiente Reconnect genera QR nuevo | En frontend: avisar al usuario y pedir "Reconectar" de nuevo para obtener QR |
| Canal se desconecta con jobs en cola | Jobs fallan al procesarse (Canal no disponible) | Escuchar channel.status; reencolar o avisar cuando reconecte |
| Tu WebSocket se cae | Dejas de recibir eventos; la cola sigue funcionando | Reconectar WS y subscribe; usar GET status si necesitas confirmar envío |
| Job expira antes de procesarse | Estado EXPIRED, no se envía | TTL acorde a tu caso; no encolar en masa con canal desconectado |
| Rate limit (2/día por número) | Job FAILED, RATE_LIMITED | No superar 2/día por número; no reintentar en bucle |
| Cooldown activo | Job reencolado con delay | Asumir posible cambio de orden de entrega |
| Eliminas canal con cola llena | Worker se cierra; jobs en Redis sin consumir | Evitar borrar con muchos pendientes o asumir pérdida |
| Token expirado | 401 en todas las peticiones con Bearer | Renovar token (POST /auth) y reintentar |
| Duplicas POST /notifications | Dos jobs, posible doble mensaje | Idempotency en tu backend o evitar doble envío en UI |
| Redis/PostgreSQL caídos | Errores al encolar o al procesar | Monitorizar y reintentar; asumir posible inconsistencia |

Si quieres que algún edge case se cubra con un comportamiento distinto en la API (por ejemplo reintentos automáticos o drenado de cola al eliminar canal), se puede valorar como mejora del servicio.
