# AXIOM — Imagen de producción (topología de referencia, Fase VI)
#
# Multi-stage: builder con Bun (gestor del repo, mantiene bun.lock) y runtime
# con Node. El runtime NO usa Bun a propósito: ejecutar `.next/standalone`
# con Bun falla al cargar `next/dist/compiled/next-server/app-page-turbo.runtime.prod.js`
# ("Expected CommonJS module to have a function wrapper"), verificado el
# 2026-12-08 en docs/audits/PHASE-VI-INFRAESTRUCTURA-DESPLEGUE.md.
#
# Base glibc (bookworm-slim), no alpine: los motores de Prisma se descargan
# para el libc detectado y musl obliga a fijar binaryTargets a mano.
#
# SIN HEALTHCHECK: el proyecto no expone una ruta de salud sin efectos
# secundarios, y añadirla ampliaría la superficie expuesta. Usa comprobación
# TCP del orquestador (Railway/Coolify/k8s la ofrecen) contra el puerto 3000.

# ---------- builder ----------
FROM oven/bun:1.3.14 AS builder

WORKDIR /app

# Dependencias primero: la capa se reutiliza mientras no cambie el lockfile.
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

# Código y esquema.
COPY prisma ./prisma
COPY tsconfig.json next.config.ts postcss.config.mjs tailwind.config.ts eslint.config.mjs components.json ./
COPY public ./public
COPY src ./src

# Cliente de Prisma generado (necesario en tiempo de build y de ejecución).
RUN bun run db:generate

# `output: "standalone"` produce .next/standalone con server.js y su node_modules.
RUN bun run build

# ---------- runtime ----------
FROM node:24-bookworm-slim AS runner

WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

# openssl lo usa Prisma para el motor de consulta.
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# El artefacto standalone ya lleva su propio node_modules (trazado por Next).
COPY --from=builder /app/.next/standalone ./
# Next exige copiarlos a mano junto al bundle standalone.
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public

# Sin privilegios: el proceso no necesita escribir en la imagen.
USER node

EXPOSE 3000

CMD ["node", "server.js"]