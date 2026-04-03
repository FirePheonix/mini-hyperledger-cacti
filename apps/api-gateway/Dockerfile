FROM node:20-alpine AS base
RUN npm install -g pnpm@8
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-workspace.yaml ./
COPY packages/types/package.json ./packages/types/
COPY packages/config/package.json ./packages/config/
COPY packages/logger/package.json ./packages/logger/
COPY packages/persistence/package.json ./packages/persistence/
COPY packages/core/package.json ./packages/core/
COPY packages/policy-engine/package.json ./packages/policy-engine/
COPY packages/verifier/package.json ./packages/verifier/
COPY packages/connectors/ethereum/package.json ./packages/connectors/ethereum/
COPY packages/connectors/fabric/package.json ./packages/connectors/fabric/
COPY packages/connectors/mock-ledger/package.json ./packages/connectors/mock-ledger/
COPY apps/api-gateway/package.json ./apps/api-gateway/
RUN pnpm install --frozen-lockfile

FROM deps AS builder
COPY tsconfig.json ./
COPY packages/ ./packages/
COPY apps/api-gateway/ ./apps/api-gateway/
RUN pnpm --filter @cacti-bridge/types build
RUN pnpm --filter @cacti-bridge/config build
RUN pnpm --filter @cacti-bridge/logger build
RUN pnpm --filter @cacti-bridge/persistence build
RUN pnpm --filter @cacti-bridge/core build
RUN pnpm --filter @cacti-bridge/policy-engine build
RUN pnpm --filter @cacti-bridge/verifier build
RUN pnpm --filter @cacti-bridge/connector-ethereum build
RUN pnpm --filter @cacti-bridge/connector-fabric build
RUN pnpm --filter @cacti-bridge/connector-mock build
RUN pnpm --filter @cacti-bridge/api-gateway build

FROM node:20-alpine AS runner
RUN npm install -g pnpm@8
WORKDIR /app
RUN addgroup -S bridge && adduser -S bridge -G bridge
COPY --from=builder /app/package.json /app/pnpm-workspace.yaml ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/apps/api-gateway/dist ./apps/api-gateway/dist
COPY --from=builder /app/apps/api-gateway/package.json ./apps/api-gateway/
RUN mkdir -p /app/data && chown bridge:bridge /app/data
USER bridge
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=10s --start-period=15s \
  CMD wget -qO- http://localhost:3000/api/v1/health/live || exit 1
CMD ["node", "apps/api-gateway/dist/index.js"]
