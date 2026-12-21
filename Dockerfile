FROM node:22-bookworm-slim AS build

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"

WORKDIR /app

RUN corepack enable

COPY . .

RUN corepack pnpm install --frozen-lockfile
RUN BASE_PATH=/ PORT=5000 corepack pnpm --filter @workspace/pdam-tracker run build

FROM node:22-bookworm-slim AS runtime

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
ENV NODE_ENV=production
ENV PORT=3000

WORKDIR /app

RUN corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

RUN corepack pnpm install --prod --frozen-lockfile --filter workspace

COPY --from=build --chown=node:node /app/api ./api
COPY --from=build --chown=node:node /app/server ./server
COPY --from=build --chown=node:node /app/artifacts/pdam-tracker/src/lib/digitasi.ts ./artifacts/pdam-tracker/src/lib/digitasi.ts
COPY --from=build --chown=node:node /app/artifacts/pdam-tracker/dist/public ./artifacts/pdam-tracker/dist/public

USER node

EXPOSE 3000

CMD ["node", "--import", "tsx", "server/index.ts"]
