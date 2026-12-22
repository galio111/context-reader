FROM node:22-alpine AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
# Mainland build downloads use the regional mirror; npm ci still verifies the
# committed lockfile versions and integrity hashes for every package.
RUN npm ci --registry=https://registry.npmmirror.com

FROM node:22-alpine AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=dependencies /app/node_modules ./node_modules
COPY . .
RUN npm run verify:release-contracts && npm run build

FROM node:22-alpine AS runner
RUN sed -i 's/dl-cdn.alpinelinux.org/mirrors.cloud.tencent.com/' /etc/apk/repositories && apk add --no-cache mupdf-tools
WORKDIR /app
ARG CONTEXT_READER_RELEASE_ID=unknown
ARG CONTEXT_READER_PARENT_RELEASE_ID=unknown
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    CONTEXT_READER_RELEASE_ID=$CONTEXT_READER_RELEASE_ID \
    CONTEXT_READER_PARENT_RELEASE_ID=$CONTEXT_READER_PARENT_RELEASE_ID
RUN addgroup --system --gid 1001 nodejs \
    && adduser --system --uid 1001 nextjs
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/ops/mainland/start-mainland-app.mjs ./start-mainland-app.mjs
RUN mkdir -p /app/.next/cache/images && chown -R nextjs:nodejs /app/.next/cache
COPY --from=builder /app/scripts/regenerate-study-dictionary.mjs /app/dictionary-worker.mjs
RUN mkdir -p /app/dictionary-jobs && chown nextjs:nodejs /app/dictionary-jobs && chmod 700 /app/dictionary-jobs
USER nextjs
EXPOSE 3000
CMD ["node", "start-mainland-app.mjs"]
