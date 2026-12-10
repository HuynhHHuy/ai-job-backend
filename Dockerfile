# syntax=docker/dockerfile:1

# Backend image (S1-09). One image for every process (ADR-002, ADR-012);
# Docker Compose picks the command:
#   API (default):  node dist/main.js
#   migrations:     prisma migrate deploy   (one-off container, before `up`)
#   seed admin:     node dist/scripts/seed.js
#   worker (S3-05): node dist/worker.js
# Configuration comes from the environment only (src/config/env.schema.ts):
# no .env file is copied in.

ARG NODE_VERSION=22

FROM node:${NODE_VERSION}-bookworm-slim AS base
WORKDIR /app
# openssl: Prisma's schema engine (`prisma migrate deploy`) links against it.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*
# pnpm at the version in package.json's `packageManager`.
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml prisma.config.ts ./
# `postinstall` runs `prisma generate`, which reads the schema.
COPY prisma ./prisma

# Every dependency, then the compiled app in dist/.
FROM base AS build
RUN pnpm install --frozen-lockfile
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN pnpm build

# Production dependencies only. `prisma` is one of them: the image runs its
# own migrations.
FROM base AS prod-deps
RUN pnpm install --prod --frozen-lockfile

FROM base AS runtime
ENV NODE_ENV=production \
  PATH=/app/node_modules/.bin:$PATH
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
# Files stay owned by root: the app only reads them.
USER node
EXPOSE 3000
# No HEALTHCHECK here: the worker has no HTTP port. Compose probes the API
# at GET /health (api-spec.md section 3.10).
# node as PID 1 receives SIGTERM itself; setupApp() enables shutdown hooks.
CMD ["node", "dist/main.js"]
