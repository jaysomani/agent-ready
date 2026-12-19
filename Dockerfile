# Build everything once; the worker and web images take what they need.
FROM mcr.microsoft.com/playwright:v1.66.0-noble AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY packages/store/package.json packages/store/
COPY packages/cli/package.json packages/cli/
COPY apps/worker/package.json apps/worker/
COPY apps/web/package.json apps/web/
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && npm run build -w apps/web

# Worker: runs Chromium, so it keeps the Playwright base image.
FROM mcr.microsoft.com/playwright:v1.66.0-noble AS worker
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app /app
USER pwuser
CMD ["npx", "tsx", "apps/worker/src/main.ts"]

# Web: the Nuxt server bundle only.
FROM node:22-slim AS web
WORKDIR /app
ENV NODE_ENV=production PORT=3000
COPY --from=build /app/apps/web/.output ./.output
USER node
EXPOSE 3000
CMD ["node", ".output/server/index.mjs"]
