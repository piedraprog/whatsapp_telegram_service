# Guía de Despliegue en VPS (WhatsApp Notification API)

Esta guía explica cómo desplegar el API de notificaciones en un servidor VPS que ya cuenta con los servicios de bases de datos (PostgreSQL y Redis) compartidos con otros contenedores.

## ¿Por qué esta estrategia?
Dado que ya existen instancias de PostgreSQL (para RifaExpress) y Redis (para CRM), el archivo `docker-compose.prod.yml` levanta **exclusivamente** el contenedor del API y se conecta a estos servicios existentes usando una red de Docker (`shared_network`). Esto optimiza la CPU y la RAM de tu servidor.

> **Importante:** El puerto expuesto por el API en el VPS será el **3001** (para no chocar con otra app que ya ocupe el 3000). Internamente el contenedor de Docker sigue usando el 3000.

---

## Instrucciones Paso a Paso

### 1. Descarga / Actualiza el código en el VPS
Asegúrate de tener la versión más reciente del código en tu VPS.
```bash
cd /ruta/hacia/tu/whatsapp-notification-api
git pull origin main  # o la rama que uses
```

### 2. Preparar el Entorno (.env)
Docker Compose inyectará automáticamente las variables de entorno dentro del contenedor gracias a la directiva `env_file: .env` que está definida en el `docker-compose.prod.yml`.

Para que esto funcione, **debes crear un archivo llamado literalmente `.env`** en la misma carpeta donde tienes el código en tu VPS.

```bash
# Opción A: Copiar el de ejemplo y editarlo
cp .env.example .env
nano .env

# Opción B: Crear uno nuevo de cero
nano .env
```

Dentro de ese archivo de texto `.env`, debes pegar y configurar tus variables de entorno usando **los nombres de los contenedores** de las bases de datos en lugar de `localhost`.

Por ejemplo:
```env
# Si el contenedor de postgres que ya tienes se llama "rifa-postgres"
DATABASE_URL=postgresql://whatsapp_user:whatsapp_pass@rifa-postgres:5432/whatsapp_notifications

# Si el contenedor de redis que ya tienes se llama "crm-redis"
REDIS_HOST=crm-redis
REDIS_PORT=6379

PORT=3000
```
*(Nota: Debes haber creado la base de datos `whatsapp_notifications` y sus respectivos usuarios en la instancia compartida de Postgres antes de correr este servicio.)*

### 3. Crear la red compartida (Si no existe)
Revisa si la red `shared_network` ya existe:
```bash
docker network ls | grep shared_network
```
Si no existe, créala:
```bash
docker network create shared_network
```

### 4. Conectar los contenedores existentes a la red compartida
Para que el API pueda hablar con la Base de datos y Redis, los contenedores actuales deben pertenecer a la `shared_network`.

```bash
# Cambia "rifa-postgres" y "crm-redis" por los verdaderos nombres de tus contenedores
docker network connect shared_network rifa-postgres
docker network connect shared_network crm-redis
```

### 5. Compilar y Desplegar
Ejecutaremos la nueva configuración productiva. Al usar `--build` le indicamos a Docker que cree la nueva imagen optimizada y segura con Bun (usuario non-root).

```bash
docker compose -f docker-compose.prod.yml up -d --build
```

### 6. Verificación
Verifica que el contenedor de la API inició correctamente y que no hay errores de conexión a la base de datos o Redis:
```bash
docker logs whatsapp-notification-api -f
```

Deberías poder probar que responde accediendo a la IP de tu VPS en el puerto 3001:
```bash
curl http://localhost:3001/health
```

---

## Solución de Problemas Comunes

*   **Error: `Host not found` para la base de datos o Redis:** Significa que el API no encuentra los contenedores. Asegúrate de haber ejecutado el Paso 4 (conectar los contenedores a `shared_network`) y que sus nombres coincidan con los puestos en el archivo `.env`.
*   **Colisión de puertos `address already in use`:** Si el puerto 3001 también estuviera ocupado, edita el archivo `docker-compose.prod.yml` y cambia la línea de `ports: - '3001:3000'` a otro puerto libre en tu servidor (ej. `'3005:3000'`).
---

## Configuración de Nginx para el Dominio (wsnotification.drapie.dev)

Dado que usas Nginx para gestionar tus dominios, necesitas crear un proxy inverso que conecte las peticiones externas al contenedor del API en el puerto `3001`.

### 1. Crear el archivo de configuración de Nginx

En tu VPS, crea un nuevo archivo de configuración para tu dominio:

```bash
sudo nano /etc/nginx/sites-available/wsnotification.drapie.dev
```

### 2. Contenido del Servidor Nginx

Pega la siguiente configuración (ajusta las rutas SSL si ya tienes los certificados o usa Certbot después de este paso):

```nginx
server {
    listen 80;
    server_name wsnotification.drapie.dev;

    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
        
        # Opcional: Aumentar el timeout si hay procesos largos (como escaneo QR)
        proxy_read_timeout 60s;
        proxy_connect_timeout 60s;
    }
}
```
*Si tienes websockets habilitados (común en APIs de WhatsApp para el QR), la configuración de `Upgrade` y `Connection` arriba es crucial.*

### 3. Activar y Reiniciar Nginx

Crea el enlace simbólico para activar el sitio y verifica la sintaxis:

```bash
sudo ln -s /etc/nginx/sites-available/wsnotification.drapie.dev /etc/nginx/sites-enabled/
sudo nginx -t
```

Si todo está `ok`, reinicia Nginx y opcionalmente obtén tu certificado HTTPS con Certbot:

```bash
sudo systemctl restart nginx
# Generar SSL (si tienes certbot)
# sudo certbot --nginx -d wsnotification.drapie.dev
```


## En el caso que haya que correr una migracion correr este comando 

```bash 
docker run --rm \
  --env-file .env \
  -e NODE_ENV=development \
  --network shared_network \
  whatsapp_telegram_service-whatsapp-api \
  bun dist/main.js
```


