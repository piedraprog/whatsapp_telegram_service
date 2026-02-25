# Bruno — WhatsApp Notification API

Colección para probar los endpoints de la API con [Bruno](https://www.usebruno.com/).

## Cómo usar

1. Abre Bruno y **Open Collection** → selecciona la carpeta `bruno` de este proyecto.
2. Elige el entorno **Local** (dropdown arriba a la derecha); `base_url` apunta a `http://localhost:3000`.
3. **Generar token:** en la carpeta **Auth**, ejecuta **Generate Token**. El JWT se guarda en la variable `api_key` del entorno.
4. Los requests protegidos (ej. **Protected Example**) usan `Authorization: Bearer {{api_key}}` automáticamente.

## Autenticación

- **Público:** **Health > Health Check** y **Auth > Generate Token** (no requieren Bearer).
- **Protegidos:** requieren **Authorization: Bearer &lt;token&gt;**. El token se obtiene con **Auth > Generate Token**; el servicio lo genera pero no lo almacena. En producción, el backend guarda ese token en su env y lo envía en cada petición.

## Añadir endpoints

Crea un nuevo `.bru` en la carpeta que corresponda (o una nueva carpeta), usa `{{base_url}}` y, si es protegido, auth Bearer con `{{api_key}}`.
