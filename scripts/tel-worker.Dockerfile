# The phone channel's media worker as one always-on container (ADR 0013).
# Build from the repository root: docker build -f scripts/tel-worker.Dockerfile -t samjha-tel .
# It holds each call's audio stream, so run it near the carrier (Mumbai) and behind TLS.
FROM node:26-alpine
WORKDIR /app
ENV PORT=8787
COPY package.json package-lock.json ./
# tsx runs the TypeScript as it is, so the worker and the app share one engine with no second build.
RUN npm ci --ignore-scripts && npm rebuild esbuild
COPY tsconfig.json ./
COPY src ./src
COPY scripts/tel-worker.ts ./scripts/tel-worker.ts
COPY public/audio-tel ./public/audio-tel
RUN addgroup -S -g 1001 samjha && adduser -S -u 1001 -G samjha samjha
USER samjha
EXPOSE 8787
CMD ["node_modules/.bin/tsx", "scripts/tel-worker.ts"]
