FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY vite.config.js ./
COPY web ./web
COPY public ./public
# Die Oberfläche bindet für die Online-Demo den Server-Kern ein (server/core.js).
COPY server ./server
RUN pnpm build

FROM node:22-alpine
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --prod --frozen-lockfile
COPY server ./server
COPY --from=build /app/dist ./dist
RUN mkdir /data && chown node /data
USER node
ENV NODE_ENV=production
CMD ["node", "server/main.js"]
