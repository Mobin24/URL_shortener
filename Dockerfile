# syntax=docker/dockerfile:1

# The same version as in package.json.
FROM node:26.15.1-bookworm-slim AS base
WORKDIR /app

FROM base AS pnpm
COPY --from=ghcr.io/pnpm/pnpm:12.14.0 /opt/pnpm /opt/pnpm
RUN ln -s /opt/pnpm/pnpm /usr/local/bin/pnpm
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

# --no-runtime: the base image has Node.js already.
FROM pnpm AS dependencies
RUN --mount=type=cache,id=pnpm,target=/var/cache/pnpm \
    pnpm install --store-dir /var/cache/pnpm --frozen-lockfile --no-runtime --prod

FROM pnpm AS build
RUN --mount=type=cache,id=pnpm,target=/var/cache/pnpm \
    pnpm install --store-dir /var/cache/pnpm --frozen-lockfile --no-runtime
COPY . .
RUN pnpm build

FROM base AS runtime
ENV NODE_ENV=production HOST=0.0.0.0
COPY package.json ./
COPY migrations ./migrations
COPY --from=dependencies /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
# The files belong to root, so the app cannot change its own code.
USER node
EXPOSE 3010
CMD ["node", "dist/server/index.js"]
