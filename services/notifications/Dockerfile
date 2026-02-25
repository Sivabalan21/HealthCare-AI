FROM node:20-alpine AS base
WORKDIR /app
RUN apk add --no-cache curl openssl

FROM base AS deps
COPY package*.json ./
RUN npm ci --only=production

FROM base AS builder
COPY package*.json ./
RUN npm ci
COPY . .
RUN npx prisma generate

FROM base AS runner
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/node_modules/@prisma ./node_modules/@prisma
COPY . .

# ensure a non-root user exists and node_modules are writable
RUN addgroup -g 1001 -S nodejs && adduser -S nodeuser -u 1001 \
	&& chown -R nodeuser:nodejs /app /app/node_modules /app/node_modules/.prisma /app/node_modules/@prisma

# copy entrypoint and make executable (loads Docker secrets)
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

USER nodeuser

EXPOSE 3004

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["sh", "-c", "npx prisma migrate deploy && node src/seed.js && node src/index.js"]
