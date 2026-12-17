Este repositorio forma parte del producto RifaExpress.

Memoria principal del producto:
- `rifaexpress`

Memoria técnica de este repositorio:
- `rifaexpress-whatsapp`

Antes de realizar una tarea:
1. Consulta la memoria principal `rifaexpress`.
2. Consulta la memoria técnica correspondiente a este repositorio (`rifaexpress-whatsapp`).
3. Valida la memoria contra el código actual cuando pueda estar desactualizada.

Al guardar memoria:
1. Guarda decisiones de dominio, negocio, contratos o integración en `rifaexpress`.
2. Guarda errores, convenciones e implementación específica del servicio de notificaciones WhatsApp en `rifaexpress-whatsapp`.
3. Si una decisión afecta varios repositorios, guarda un resumen transversal en `rifaexpress` y el detalle técnico de WhatsApp en `rifaexpress-whatsapp`.
4. No guardes secretos, tokens, credenciales, contenido de `.env`, claves privadas, sesiones Baileys ni información sensible.
5. No utilices el nombre del usuario de Windows, la primera carpeta del workspace ni nombres genéricos como identidad de proyecto.

Identidad Engram oficial de este repositorio:
- `rifaexpress-whatsapp`

Fuente de verdad documental:
- `vault_obsidian_negocios/framework_negocios/startups/rifaexpress/`

## Modo liviano para soporte/diagnóstico

Para preguntas generales de soporte, diagnóstico, explicación o configuración que no requieren modificar código funcional:
- No activar SDD, CodeGraph, exploración amplia del repo ni delegación de sub-agentes.
- Responder o diagnosticar directamente con inspección mínima de configuración local.
- Solo escalar a flujos pesados si el usuario lo pide explícitamente o si la tarea cambia a implementación/revisión estructural de código.

## Learned Workspace Facts

- `.codegraph/` y `graphify-out/` son índices locales regenerables para agentes; mantenerlos en `.gitignore`, no versionarlos.
- Servicio NestJS independiente (Baileys + BullMQ + PostgreSQL + Redis) para canales WhatsApp y envío asíncrono; se integra con RifaExpress, no es el backend principal.
- Estado producto (canónico): `03_product/trabajo-hoy.md` (v4.0 — activo como producto instalable dedicado Opción A, sin monorepo). Prioridad actual: estabilización, CVEs y despliegue limpio.
