# Haven: production image for Render (docs/MISE-EN-PRODUCTION-RENDER.md) or Google Cloud Run (docs/MISE-EN-PRODUCTION.md).

# 1. Build the site with every tool (Vite, Tailwind, TypeScript).
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# Public browser key, compiled into the site (optional).
ARG GOOGLE_MAPS_PLATFORM_KEY=
ENV GOOGLE_MAPS_PLATFORM_KEY=$GOOGLE_MAPS_PLATFORM_KEY
# Version shown with each recorded error (Render gives the commit at build time).
ARG RENDER_GIT_COMMIT=
ENV RENDER_GIT_COMMIT=$RENDER_GIT_COMMIT
RUN npm run build

# 2. Run the server with production dependencies only.
FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production \
    TZ=Europe/Paris \
    PORT=8080
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY . .
COPY --from=build /app/dist ./dist
USER node
EXPOSE 8080
# node directly (not npm): Cloud Run's SIGTERM reaches the server, which saves the audience totals before stopping.
CMD ["node", "--import", "tsx", "server.ts"]
