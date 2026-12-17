# AGENTS.md — `whatsapp-notification-api`

Servicio independiente de notificaciones por WhatsApp para **RifaExpress** (NestJS 11 + Bun + Baileys + BullMQ + PostgreSQL + Redis).

- **Producto**: activo como parte del stack instalable dedicado (Opción A, sin monorepo). Fuente canónica: `vault_obsidian_negocios/framework_negocios/startups/rifaexpress/03_product/trabajo-hoy.md` (v4.0).
- **Identidad Engram oficial**: `rifaexpress-whatsapp` (consultar `rifaexpress` para contratos transversales).

## Estándar de trabajo y entrega (v0.3 + Polar)

- **Rama y PR**: una rama por bloque/fase (`feat/...`, `fix/...`, `chore/...`) y un PR agrupado revisable; nunca hacer merge a `main` sin autorización expresa de José.
- **Commits**: Conventional Commits estrictos; nunca agregar `Co-Authored-By` ni atribución a IA.
- **Worktree**: un solo escritor por copia/worktree de Orca; no crear clones ni worktrees fuera de Orca.
- **Verificación obligatoria antes de PR**:
  - `bun run build`
  - Revisar `bun audit --prod --audit-level=high` al tocar dependencias.

## Convenciones técnicas clave

- **Puerto y Docker**: el servicio escucha en `PORT=3601`; `Dockerfile`, `docker-compose.yml` y `docker-compose.prod.yml` deben mantenerse alineados a `3601`.
- **Esquema DB en instalación limpia**: `DatabaseModule` soporta `DB_SYNCHRONIZE=true` para el primer arranque de una instancia nueva (luego volver a `false`).
- **Resiliencia**: BullMQ usa reintentos con backoff exponencial; `BaileysSessionService` conserva `channel_auth_state` ante micro-cortes de red y solo borra credenciales cuando WhatsApp invalida explícitamente la sesión.
- **Índices locales**: `.codegraph/` y `graphify-out/` son regenerables; mantener en `.gitignore` y no copiar entre worktrees.

## Memoria Engram

1. Consulta `rifaexpress` y `rifaexpress-whatsapp` antes de cambios estructurales y valida contra el código actual.
2. Nunca guardes secretos, tokens, credenciales, contenido de `.env` ni sesiones Baileys en memoria o en el repo.

## Modo liviano para soporte/diagnóstico

Para preguntas de soporte, diagnóstico o explicación sin cambios de código: responde con inspección mínima sin activar SDD, CodeGraph ni exploración amplia.
