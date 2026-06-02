# Jasu

Jasu is a fast PostgreSQL client for Windows desktop and self-hosted Docker web deployments.

## Requirements

- Node.js 24+
- pnpm 10+
- Rust stable with Cargo
- Windows desktop builds: Microsoft C++ Build Tools and WebView2 Runtime
- Docker Desktop for the web deployment

Rust is not bundled in this repository. On Windows, install it with `rustup-init.exe`, then restart the terminal so `%USERPROFILE%\.cargo\bin` is on `PATH`.

## Quick Start

```bash
pnpm install
pnpm dev:web
```

For the Rust API after installing Rust:

```bash
cargo run -p pgvault-api
```

For Docker:

```bash
docker compose up --build
```

## Single Image Docker

Build and run the self-contained image:

```bash
docker build -t jasu:latest .
docker run --rm -p 8080:8080 -v jasu-data:/data jasu:latest
```

Open `http://localhost:8080`. Connections, SSH tunnel settings, themes and AI provider settings are stored in the `/data` volume. Set `JASU_SECRET` for a stable encryption key in production-like runs:

```bash
docker run --rm -p 8080:8080 -v jasu-data:/data -e JASU_SECRET=change-this-secret jasu:latest
```

## Self-host with Docker Compose

After the image is published to GHCR, another machine can run Jasu with only this compose file:

```yaml
services:
  jasu:
    image: ghcr.io/<owner>/jasu:latest
    ports:
      - "8080:8080"
    environment:
      JASU_ADDR: 0.0.0.0:8080
      JASU_API_TOKEN: ${JASU_API_TOKEN}
      JASU_SECRET: ${JASU_SECRET}
      JASU_DATA_DIR: /data
    volumes:
      - jasu-data:/data
    restart: unless-stopped

volumes:
  jasu-data:
```

Use a strong `JASU_API_TOKEN`; the web UI asks for this token and stores it only in `sessionStorage`. Keep both the Docker volume and `JASU_SECRET`: saved database passwords, SSH credentials and AI tokens are encrypted with that secret, so changing it makes existing encrypted values unreadable. The old `PGVAULT_*` environment names remain supported as aliases for existing installs.

## Themes

Jasu ships with four presets: `Mono Ledger`, `Night Console`, `Canopy` and `Nebula`. Open `Temas` from the top bar to switch them. The `Personalizado` option accepts HEX color codes and applies the palette live; the choice is stored locally in the browser.

## SSH Tunnels

When creating a connection, enable `SSH tunnel` and provide the bastion host, port, user and either password or private key. Jasu opens a local in-process SSH tunnel, then connects PostgreSQL through that tunnel. If `Host key fingerprint` is empty, Jasu trusts the first key it sees and saves that fingerprint with the encrypted connection; future mismatches are rejected.

## Architecture

- `packages/ui`: shared React 19 UI.
- `packages/contracts`: TypeScript API contracts and clients.
- `apps/web`: Vite web shell for Docker/self-hosted mode.
- `apps/desktop`: Tauri desktop shell.
- `apps/api`: axum API for Docker mode.
- `crates/pgvault-core`: PostgreSQL pools, query execution and schema introspection.
- `crates/pgvault-api-contract`: serde/OpenAPI wire contracts.
