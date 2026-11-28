FROM node:26-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:26-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:26-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    NEXT_TELEMETRY_DISABLED=1
RUN addgroup -S -g 1001 samjha && adduser -S -u 1001 -G samjha samjha
COPY --from=build --chown=samjha:samjha /app/.next/standalone ./
COPY --from=build --chown=samjha:samjha /app/.next/static ./.next/static
COPY --from=build --chown=samjha:samjha /app/public ./public
USER samjha
EXPOSE 3000
CMD ["node", "server.js"]
