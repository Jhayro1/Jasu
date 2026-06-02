# Development

## Local web

```bash
pnpm install
pnpm dev:web
```

The web app proxies `/api` to `http://localhost:3000`.

## API

Install Rust stable first, then:

```bash
$env:JASU_API_TOKEN = "dev-token"
cargo run -p pgvault-api
```

All `/api/*` routes require:

```text
Authorization: Bearer dev-token
```

## Desktop

Install Rust, Microsoft C++ Build Tools and WebView2, then:

```bash
pnpm dev:desktop
```

## Docker

```bash
$env:JASU_API_TOKEN = "dev-token"
docker compose up --build
```

Open `http://localhost:8080`.

For a bundled development PostgreSQL instance:

```bash
docker compose --profile devdb up --build
```

The app writes encrypted settings to the `jasu-data` volume. Keep `JASU_SECRET` stable when testing saved connections, otherwise saved passwords and SSH keys cannot be decrypted. Legacy `PGVAULT_*` environment variables still work for existing local setups.
