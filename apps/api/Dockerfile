# Build context is the repository root. Runtime image build verified; full stack runtime still unverified.
FROM node:24-bookworm-slim AS base
WORKDIR /app
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

FROM base AS dependencies
COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json
# Install the root workspace lockfile, including Prisma 6.19 CLI (devDependency).
# Skip lifecycle hooks until the schema exists; generate the client explicitly.
RUN npm ci --ignore-scripts
COPY apps/api/prisma ./apps/api/prisma
RUN npm run db:generate --workspace apps/api
COPY infra ./infra

# Init-bucket and migrate need dependencies/schema but not the application build.
FROM dependencies AS tooling
USER node
CMD ["npm", "run", "db:migrate", "--workspace", "apps/api"]

FROM dependencies AS build
COPY apps/api ./apps/api
RUN npm run build --workspace apps/api

FROM base AS runtime
ENV NODE_ENV=production PORT=4000
COPY --from=dependencies --chown=node:node /app/package.json /app/package-lock.json ./
# Retain the CLI/dependencies so this image also supports db:migrate explicitly.
# This is larger than a production-only dependency image by design.
COPY --from=dependencies --chown=node:node /app/node_modules ./node_modules
COPY --from=dependencies --chown=node:node /app/apps/api/package.json ./apps/api/package.json
COPY --from=dependencies --chown=node:node /app/apps/web/package.json ./apps/web/package.json
COPY --from=dependencies --chown=node:node /app/apps/api/prisma ./apps/api/prisma
COPY --from=build --chown=node:node /app/apps/api/dist ./apps/api/dist
USER node
EXPOSE 4000
CMD ["npm", "run", "start", "--workspace", "apps/api"]
