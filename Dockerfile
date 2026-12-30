FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build:frontend && npm prune --omit=dev

FROM node:22-slim
ENV NODE_ENV=production PORT=3001 THREADBOUND_HOST=0.0.0.0 THREADBOUND_DB_PATH=/data/threadbound.sqlite
WORKDIR /app
COPY --from=build /app /app
RUN mkdir /data && chown node:node /data
# Which commit this is, so /health can say what is running. Last, because it changes with every build.
ARG THREADBOUND_VERSION=dev
ENV THREADBOUND_VERSION=$THREADBOUND_VERSION
USER node
VOLUME /data
EXPOSE 3001
# Checks often while starting: visitors are only let in once it is healthy.
HEALTHCHECK --interval=30s --timeout=10s --start-period=90s --start-interval=3s CMD ["node", "-e", "fetch('http://127.0.0.1:3001/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "src/server.js"]
