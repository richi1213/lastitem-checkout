FROM node:24-slim AS deps
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

# One-off job: applies the SQL migrations, adds missing products, then exits.
FROM deps AS migrate
COPY drizzle.config.ts tsconfig.json ./
COPY src/env.ts ./src/env.ts
COPY src/db ./src/db
COPY scripts/seed.ts ./scripts/seed.ts
COPY drizzle ./drizzle
USER node
CMD ["sh", "-c", "node --run db:migrate && node --run db:seed"]

FROM deps AS build
ENV NEXT_TELEMETRY_DISABLED=1
COPY . .
RUN pnpm build

FROM node:24-slim AS app
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=node:node /app/.next/standalone ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=15s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "server.js"]
