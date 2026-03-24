FROM oven/bun:1.3 AS base
WORKDIR /app

FROM base AS deps
COPY package.json bunfig.toml turbo.json tsconfig.base.json vitest.workspace.ts ./
COPY apps ./apps
COPY packages ./packages
RUN bun install --frozen-lockfile

FROM oven/bun:1.3-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps ./apps
COPY --from=deps /app/packages ./packages
COPY package.json turbo.json tsconfig.base.json bunfig.toml vitest.workspace.ts ./
EXPOSE 3000
USER bun
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 CMD bun -e "fetch('http://localhost:3000/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["bun", "run", "--cwd", "apps/mcp-server", "start"]
