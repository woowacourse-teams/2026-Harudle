FROM node:24-bookworm-slim AS builder

WORKDIR /workspace

RUN corepack enable \
    && corepack prepare pnpm@11.20.0 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .prettierrc ./
COPY web/package.json ./web/package.json

RUN pnpm install --frozen-lockfile

COPY web ./web

WORKDIR /workspace/web

ARG REACT_APP_POSTHOG_KEY
ARG REACT_APP_POSTHOG_HOST

RUN pnpm build

FROM nginx:1.30.8-alpine3.24 AS runtime

COPY nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /workspace/web/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD wget -q -O /dev/null http://127.0.0.1/health || exit 1
