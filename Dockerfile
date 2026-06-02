FROM node:24-bookworm-slim AS web-builder

WORKDIR /repo
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/web/package.json apps/web/package.json
COPY packages/ui/package.json packages/ui/package.json
COPY packages/contracts/package.json packages/contracts/package.json
COPY tsconfig.base.json eslint.config.js ./
COPY apps/web apps/web
COPY packages packages
RUN pnpm install --frozen-lockfile
RUN pnpm build:web

FROM rust:1.91-slim-bookworm AS api-builder

RUN apt-get update \
  && apt-get install -y --no-install-recommends pkg-config ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /repo
COPY Cargo.toml Cargo.lock ./
COPY crates ./crates
COPY apps/api ./apps/api
COPY apps/desktop/src-tauri ./apps/desktop/src-tauri
RUN cargo build --locked --release -p pgvault-api

FROM debian:bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates postgresql-client \
  && rm -rf /var/lib/apt/lists/* \
  && useradd --system --create-home --home-dir /home/jasu --shell /usr/sbin/nologin jasu \
  && mkdir -p /data \
  && chown -R jasu:jasu /data

COPY --from=api-builder /repo/target/release/pgvault-api /pgvault-api
COPY --from=web-builder /repo/apps/web/dist /app/web
ENV JASU_ADDR=0.0.0.0:8080
ENV JASU_DATA_DIR=/data
ENV JASU_STATIC_DIR=/app/web
EXPOSE 8080
USER jasu
CMD ["/pgvault-api"]
