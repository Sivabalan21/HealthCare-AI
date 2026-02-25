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
RUN mkdir -p /app/uploads/patient-docs /app/uploads/medical-images /app/uploads/guidelines
COPY --from=deps /app/node_modules ./node_modules
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/node_modules/@prisma ./node_modules/@prisma
COPY . .

RUN addgroup -g 1001 -S nodejs && adduser -S nodeuser -u 1001
RUN chown -R nodeuser:nodejs /app/uploads
# ensure node_modules are writable by runtime user
RUN chown -R nodeuser:nodejs /app /app/node_modules /app/node_modules/.prisma /app/node_modules/@prisma

# copy entrypoint and make executable (loads Docker secrets)
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

USER nodeuser

EXPOSE 3002

CMD ["sh", "-c", "npx prisma migrate deploy && node src/seed.js && node src/index.js"]
