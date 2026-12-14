# Build from the repository root: docker build -f apps/api/Dockerfile .
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/smqr/package.json packages/smqr/
COPY apps/api/package.json apps/api/
RUN npm ci --workspace packages/smqr --workspace apps/api --include-workspace-root
COPY packages/smqr packages/smqr
COPY apps/api apps/api
RUN npm run build -w packages/smqr && npm run build -w apps/api \
 && npm prune --omit=dev --workspace packages/smqr --workspace apps/api

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
RUN apk add --no-cache tini
COPY --from=build --chown=node:node /app/node_modules node_modules
COPY --from=build --chown=node:node /app/packages/smqr/package.json packages/smqr/package.json
COPY --from=build --chown=node:node /app/packages/smqr/dist packages/smqr/dist
COPY --from=build --chown=node:node /app/apps/api/package.json apps/api/package.json
COPY --from=build --chown=node:node /app/apps/api/dist apps/api/dist
USER node
WORKDIR /app/apps/api
EXPOSE 8080
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "dist/server.js"]
