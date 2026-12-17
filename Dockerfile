# syntax=docker/dockerfile:1.4
# Build stage: Bun (más ligero y rápido que Node/npm)
FROM oven/bun:1-alpine AS builder
WORKDIR /app

# Solo package.json + bun.lock: si no cambian, esta capa se reutiliza y no se vuelven a descargar dependencias
COPY package.json bun.lock ./
RUN --mount=type=cache,target=/root/.bun/install/cache \
  bun install --frozen-lockfile --ignore-scripts

COPY tsconfig*.json nest-cli.json ./
COPY src ./src
RUN bun run build

# Production stage
FROM oven/bun:1-alpine AS production
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3601

# Security: Run as non-root user
RUN addgroup -g 1001 -S bunuser && adduser -S bunuser -u 1001 -G bunuser

COPY --chown=bunuser:bunuser package.json bun.lock ./
RUN --mount=type=cache,target=/root/.bun/install/cache \
  bun install --frozen-lockfile --production --ignore-scripts

COPY --from=builder --chown=bunuser:bunuser /app/dist ./dist

# Switch to non-root user
USER bunuser

EXPOSE 3601
# Healthcheck sin wget/curl: usar Bun
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD bun -e "const http=require('http'); const port=Number(process.env.PORT||3601); const req=http.get({host:'127.0.0.1', port, path:'/health'}, res => process.exit(res.statusCode===200?0:1)); req.on('error', () => process.exit(1));"

CMD ["bun", "dist/main.js"]
