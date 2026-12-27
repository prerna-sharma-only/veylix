# Build the TypeScript backend and prepare its SQL migrations.
FROM node:22-bookworm-slim AS build

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY tsconfig.json ./
COPY src ./src
RUN npm run build \
    && mkdir -p dist/database/migrations \
    && cp src/database/migrations/*.sql dist/database/migrations/ \
    && npm prune --omit=dev

# Runtime image contains only production dependencies and compiled output.
FROM node:22-bookworm-slim AS runtime


ENV NODE_ENV=production
WORKDIR /app

COPY --from=build --chown=node:node /app/package*.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node supabase-root.crt ./supabase-root.crt

USER node

EXPOSE 3000

CMD ["node", "dist/server.js"]
