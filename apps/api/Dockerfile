# Build a partir da raiz do monorepo: docker build -f apps/api/Dockerfile .
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci -w apps/api --include-workspace-root=false
COPY apps/api apps/api
RUN npm run build -w apps/api

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci -w apps/api --include-workspace-root=false --omit=dev && npm cache clean --force
COPY --from=build /app/apps/api/dist apps/api/dist
# Fotos dos produtos do seed (não passam pelo tsc)
COPY apps/api/seed-assets apps/api/seed-assets
WORKDIR /app/apps/api
RUN mkdir -p uploads documents && chown node:node uploads documents
USER node
EXPOSE 3333
# Popula o banco só na primeira subida e inicia a API
CMD ["sh", "-c", "node dist/db/seed.js --if-empty && node dist/server.js"]
