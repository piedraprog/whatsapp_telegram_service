# WhatsApp Notification Logger API

Servicio de logging para WhatsApp que permite enviar notificaciones automáticas desde aplicaciones backend usando Baileys.

## 🚀 Características

- API REST para recibir mensajes de log
- Integración con WhatsApp usando Baileys
- Sistema de autenticación y gestión de sesiones
- Manejo de errores y reconexiones automáticas
- Base de datos PostgreSQL para persistencia
- Diferentes niveles de log (info, warn, error, debug)

## 📋 Prerrequisitos

- Node.js 18+ o Bun
- Docker y Docker Compose
- Git

## 🛠️ Instalación

### 1. Clonar el repositorio
```bash
git clone <repository-url>
cd whatsapp-notification-api
```

### 2. Instalar dependencias
```bash
bun install
```

### 3. Configurar variables de entorno
```bash
cp env.example .env
# Editar .env con tus configuraciones
```

### 4. Iniciar base de datos
```bash
# Iniciar PostgreSQL y pgAdmin
bun run db:start

# O manualmente:
docker-compose up -d postgres pgadmin
```

### 5. Ejecutar migraciones
```bash
bun run migration:run
```

### 6. Iniciar la aplicación
```bash
# Desarrollo
bun run start:dev

# Producción
bun run build
bun run start:prod
```

## 🗄️ Base de Datos

### Acceso a pgAdmin
- URL: http://localhost:5050
- Email: admin@whatsapp.com
- Password: admin123

### Comandos útiles
```bash
# Iniciar base de datos
bun run db:start

# Detener base de datos
bun run db:stop

# Resetear base de datos (¡cuidado!)
bun run db:reset
```

## 📡 API Endpoints

### Enviar log
```http
POST /api/whatsapp/log
Content-Type: application/json

{
  "message": "Usuario registrado exitosamente",
  "level": "info",
  "timestamp": "2025-01-15T10:30:00Z",
  "metadata": {
    "userId": "123",
    "action": "register"
  },
  "recipients": ["+1234567890"]
}
```

### Obtener estado de conexión
```http
GET /api/whatsapp/status
```

### Reconectar WhatsApp
```http
POST /api/whatsapp/reconnect
```

## 🔧 Configuración

### Variables de entorno (.env)
```env
# Database
DATABASE_HOST=localhost
DATABASE_PORT=5432
DATABASE_NAME=whatsapp_notifications
DATABASE_USER=whatsapp_user
DATABASE_PASSWORD=whatsapp_password

# WhatsApp
WHATSAPP_SESSION_PATH=./sessions
WHATSAPP_MAX_RETRIES=3
WHATSAPP_RETRY_DELAY=5000
WHATSAPP_ENABLE_AUTO_RECONNECT=true
WHATSAPP_DEFAULT_RECIPIENTS=

# App
PORT=3000
NODE_ENV=development
```

## 🧪 Testing

```bash
# Tests unitarios
bun run test

# Tests con coverage
bun run test:cov

# Tests e2e
bun run test:e2e
```

## 📝 Scripts disponibles

```bash
# Desarrollo
bun run start:dev          # Iniciar en modo desarrollo
bun run build              # Compilar para producción
bun run lint               # Linter y formateo
bun run format             # Solo formateo

# Base de datos
bun run db:start           # Iniciar PostgreSQL
bun run db:stop            # Detener PostgreSQL
bun run db:reset           # Resetear base de datos

# Testing
bun run test               # Tests unitarios
bun run test:watch         # Tests en modo watch
bun run test:e2e           # Tests end-to-end
```

## 🔒 Seguridad

- Validación de números de teléfono
- Rate limiting (10 mensajes/minuto por número)
- Sanitización de mensajes
- Encriptación de sesiones

## 📊 Monitoreo

- Logs con Winston
- Métricas de envío de mensajes
- Estado de conexión WhatsApp
- Errores y reconexiones

## 🤝 Contribución

1. Fork el proyecto
2. Crea una rama para tu feature (`git checkout -b feature/AmazingFeature`)
3. Commit tus cambios (`git commit -m 'Add some AmazingFeature'`)
4. Push a la rama (`git push origin feature/AmazingFeature`)
5. Abre un Pull Request

## 📄 Licencia

Este proyecto está bajo la Licencia MIT - ver el archivo [LICENSE](LICENSE) para detalles.

## 🆘 Soporte

Si tienes problemas o preguntas:

1. Revisa los [issues](https://github.com/your-repo/issues)
2. Crea un nuevo issue con detalles del problema
3. Contacta al equipo de desarrollo

## WhatsApp / Baileys

- Se usa **@whiskeysockets/baileys@6.6.0** con configuración mínima (solo `auth` y `printQRInTerminal`), alineada con [BuilderBot Baileys Provider](https://github.com/leifermendez/builderbot-openai-assistants) y los ejemplos oficiales.
- Tras escanear el QR, WhatsApp cierra la conexión con código **515 (restart required)**; la API reconecta automáticamente en ~1 s.
- Si ves **405 / Connection Failure** antes de que aparezca el QR, es un problema conocido del handshake ([WhiskeySockets/Baileys#2370](https://github.com/WhiskeySockets/Baileys/issues/2370)). Prueba otra red o pairing por código.
- **Alternativas** si Baileys no es viable: [whatsapp-web.js](https://github.com/pedroslopez/whatsapp-web.js) (Puppeteer), [BuilderBot](https://github.com/codigoencasa/builderbot) como sidecar, o la API oficial de WhatsApp Business.

---

**Nota**: Este servicio usa Baileys, una librería no oficial de WhatsApp. Usa con responsabilidad y respeta los términos de servicio de WhatsApp.
