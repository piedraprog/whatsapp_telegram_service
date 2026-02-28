# syntax=docker/dockerfile:1.4
# Build stage: Bun (más ligero y rápido que Node/npm)
FROM oven/bun:1-alpine AS builder
WORKDIR /app

# Solo package.json + bun.lock: si no cambian, esta capa se reutiliza y no se vuelven a descargar dependencias
COPY package.json bun.lock ./
RUN --mount=type=cache,target=/root/.bun/install/cache \
  bun install --frozen-lockfile

COPY tsconfig*.json nest-cli.json ./
COPY src ./src
RUN bun run build

# Production stage
FROM oven/bun:1-alpine AS production
WORKDIR /app
ENV NODE_ENV=production

COPY package.json bun.lock ./
RUN --mount=type=cache,target=/root/.bun/install/cache \
  bun install --frozen-lockfile --production

COPY --from=builder /app/dist ./dist

EXPOSE 3000
# Healthcheck sin wget/curl: usar Bun
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD bun -e "require('http').get('http://localhost:3000/health', r => process.exit(r.statusCode === 200 ? 0 : 1)).on('error', () => process.exit(1))"

CMD ["bun", "dist/main.js"]
