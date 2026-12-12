# Imagem de produção do Ankyra (SPEC-92). Construída no CI para linux/arm64 e linux/amd64.
# A versão do Node vem de .nvmrc: o workflow passa --build-arg NODE_VERSION=$(cat .nvmrc).
ARG NODE_VERSION=26

FROM node:${NODE_VERSION}-alpine AS deps
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY packages/core/package.json packages/core/
COPY packages/market-data/package.json packages/market-data/
RUN npm ci --no-audit --no-fund

FROM deps AS build
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1 \
    NEXT_OUTPUT=standalone
RUN npm run build

FROM node:${NODE_VERSION}-alpine AS runtime
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    TZ=America/Sao_Paulo \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    MIGRATIONS_DIR=/app/apps/web/drizzle
# O fuso vem dos dados de ICU embutidos no Node; não precisa de tzdata.
WORKDIR /app
# Pacote standalone do Next.js (servidor e só as dependências rastreadas).
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /repo/apps/web/public ./apps/web/public
# Migrações e o migrador (drizzle-orm e pg completos; o rastreamento leva só parte deles).
COPY --from=build --chown=node:node /repo/apps/web/drizzle ./apps/web/drizzle
COPY --from=build --chown=node:node /repo/apps/web/scripts/migrate.mjs /repo/apps/web/scripts/scheduler.mjs ./apps/web/scripts/
COPY --from=deps --chown=node:node /repo/node_modules/drizzle-orm ./node_modules/drizzle-orm
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/saude > /dev/null || exit 1
# Migra e só então serve; falha na migração encerra o contêiner sem servir tráfego.
CMD ["sh", "-c", "node apps/web/scripts/migrate.mjs && exec node apps/web/server.js"]
