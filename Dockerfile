# Production & local-testing container for Astro SSR (@astrojs/node) on Cloud Run / Docker.
FROM node:22-slim AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@12.21.0 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --ignore-scripts

FROM deps AS build
COPY . .
RUN pnpm build:fast

FROM node:22-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV DATA_SOURCE=fixture
ENV HOST=0.0.0.0
ENV PORT=8080
COPY --from=build /app/dist ./dist
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/public ./public
EXPOSE 8080
CMD ["node", "dist/server/entry.mjs"]
