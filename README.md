# PARTLINK

PARTLINK is a network for finding industrial spare parts and buying them in an emergency. It connects four kinds of organization: factories, suppliers and dealers, repair shops, and the people who run the platform. When a production line stops, the factory finds the part in stock that already exists nearby. Matches are made on manufacturer part numbers and technical specifications. Every listing shows how recently its stock was confirmed. Quotations, acceptance and fulfilment are all recorded.

```
frontend/   React 19 + Vite + TypeScript single-page app
backend/    Express 5 + TypeScript API, Drizzle ORM, migrations, seed and tests
```

## Database: hosted Turso only

PARTLINK has one database: a hosted [Turso](https://turso.tech) (libSQL) instance, reached through `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`.

- There is no local SQLite file, no in-memory database and no fallback.
- At startup the backend validates that the URL is a hosted one (`libsql://`, `https://` or `wss://`). It refuses `file:` and `:memory:` URLs and exits with a clear error.
- If Turso cannot be reached at startup, the server stops and explains why. If Turso becomes unreachable while the server is running, requests get `503 DATABASE_UNAVAILABLE`. The server never switches to another database.
- Credentials live only in `backend/.env`. `backend/.env.example` contains placeholders only.

## Requirements

- Node.js 22 or newer, and npm 10 or newer
- A Turso account and the [Turso CLI](https://docs.turso.tech/cli/introduction)

## 1. Create the Turso database

```bash
turso auth login
turso db create partlink
turso db show partlink --url        # → libsql://partlink-<org>.turso.io
turso db tokens create partlink     # → auth token
```

To run the integration tests, also create a **separate** test database. The tests write and delete records, so never point them at the application database:

```bash
turso db create partlink-test
turso db show partlink-test --url
turso db tokens create partlink-test
```

## 2. Configure environment

```bash
cd backend
cp .env.example .env      # then edit .env
```

| Variable | Purpose |
| --- | --- |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | Application database (required) |
| `TURSO_TEST_DATABASE_URL`, `TURSO_TEST_AUTH_TOKEN` | Separate test database. Optional; enables the integration tests |
| `PORT` | API port (default `4000`) |
| `CORS_ORIGINS` | Allowed frontend origins, comma-separated |
| `APP_URL` | Public frontend URL, used in email links |
| `SESSION_TTL_DAYS`, `COOKIE_SECURE` | Session lifetime. Set `COOKIE_SECURE=true` behind HTTPS |
| `UPLOAD_DIR`, `MAX_UPLOAD_MB` | Where product images are stored, and the upload size limit |
| `STOCK_STALE_DAYS` | Days after which a listing's stock counts as unconfirmed |
| `DOWNTIME_BASELINE_HOURS` | Assumed conventional sourcing time. Used only for the *estimated* downtime-avoided metric |
| `EMAIL_DRIVER` | `log` writes emails to the server log; `smtp` sends them through `SMTP_*` |
| `WHATSAPP_ENABLED` | Leave `false`. See [External services](#external-services) |

The frontend has its own `frontend/.env` (copy it from `frontend/.env.example`):

| Variable | Purpose |
| --- | --- |
| `VITE_API_URL` | API origin. Leave empty in development: Vite proxies `/api` and `/uploads` to `localhost:4000` |
| `VITE_MAP_TILE_URL`, `VITE_MAP_ATTRIBUTION` | Map tile server and its attribution text (OpenStreetMap by default) |

## 3. Install, migrate, seed

```bash
cd backend
npm install
npm run db:migrate        # applies backend/migrations/*.sql to the configured Turso database
npm run db:seed           # optional demo data (refuses to run when NODE_ENV=production)

cd ../frontend
npm install
```

`npm run db:seed -- --reset` deletes and recreates the demo organizations. It only touches organizations created as demo data.

The seed creates organizations labelled "Demo ·" in the Pune area. Every demo account uses the password you set in `SEED_DEMO_PASSWORD` in `backend/.env`. It is kept out of source code on purpose:

| Account | Role |
| --- | --- |
| `admin@demo.partlink.local` | Platform administrator |
| `factory-a@demo.partlink.local` | Factory. Has a live critical bearing request |
| `factory-b@demo.partlink.local` | Factory holding surplus spares |
| `supplier@demo.partlink.local` | Verified bearing and transmission supplier |
| `supplier2@demo.partlink.local` | Supplier with verification pending |
| `pneumatics@demo.partlink.local` | Pneumatics and controls supplier |
| `repair@demo.partlink.local` | Repair shop (used and refurbished stock) |

The seed builds everything through the real services, including one completed transaction and one open request that has already been matched. As a result, the history and analytics for that data match what the application itself would have recorded.

## 4. Run in development

```bash
# terminal 1
cd backend && npm run dev          # http://localhost:4000  (runs pending migrations on start)

# terminal 2
cd frontend && npm run dev         # http://localhost:5173
```

When `EMAIL_DRIVER=log` and the app is not in production, the verification and password-reset links are written to the backend log. They are also returned in the API response, so you can complete these flows without an SMTP server.

## 5. Testing

```bash
cd backend
npm test                 # unit tests always; integration tests too when TURSO_TEST_* is set
npm run typecheck

cd ../frontend
npm run build            # type-checks and builds
```

- **Unit tests** (`backend/tests/unit`) cover part-number normalization, unit conversion, the rules for comparing specifications, and the startup guard that rejects missing or local database URLs. They need no database.
- **Integration tests** (`backend/tests/integration`) run against the separate Turso test database, using the real API through supertest. They cover:
  - authentication, sessions and access control by role
  - inventory CRUD, CSV and XLSX import, and image validation
  - the matching engine and its exclusions
  - the whole emergency workflow: request → match → quotation → accept → fulfil → complete
  - a concurrent double-accept, where exactly one accept succeeds and the other gets `409`
  - oversell protection, and release of reserved stock on cancel
  - analytics
  - migration integrity: foreign keys and indexes

  Each test file deletes the organizations it created. The suite refuses to start if the test URL is the same as the application URL.

## Deployment

**Backend**

1. Run `npm ci && npm run build`, then `npm run db:migrate`, then `npm start` (Node 22). Set `NODE_ENV=production`, `COOKIE_SECURE=true`, `EMAIL_DRIVER=smtp` with the `SMTP_*` settings, and set `CORS_ORIGINS` and `APP_URL` to the real frontend origin.
2. Give `UPLOAD_DIR` a persistent volume. To keep images in object storage instead, replace the storage functions in `backend/src/modules/inventory/images.ts`.
3. Run a single instance, or several behind a load balancer. Sessions are stored in the database, so instances share no state. The expiry sweep is safe to run on every instance.

**Frontend**

1. Run `npm ci && npm run build` and serve `frontend/dist` as static files, with a fallback to `index.html` so client-side routes work.
2. Either serve the frontend and API from the same origin, with `/api` and `/uploads` routed to the backend, or set `VITE_API_URL` to the API origin before building and add the frontend origin to `CORS_ORIGINS`. The session cookie is `SameSite=Lax`, so the frontend and API must share a registrable domain.

## External services

- **Email:** SMTP through nodemailer. Notifications are always stored in the app first. Email is an additional channel for urgent matches and workflow events.
- **WhatsApp:** not implemented. The channel interface exists (`backend/src/modules/notifications/channels.ts`), and the admin overview reports it as disabled. Connecting a provider such as the WhatsApp Business Cloud API means adding an adapter there.
- **Maps:** Leaflet with OpenStreetMap tiles. Before real production traffic, check the [OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/) and set `VITE_MAP_TILE_URL` to a commercial or self-hosted tile provider. Distances are straight-line (haversine), not road distances.

## Troubleshooting

- **`Cannot find native binding` from rolldown/vitest on Windows.** This is an npm bug with optional dependencies. Run `npm i --no-save @rolldown/binding-win32-x64-msvc` in the affected package (`backend` or `frontend`), or delete `node_modules` and `package-lock.json` and reinstall.
- **The server exits with `TURSO_DATABASE_URL must be a hosted Turso URL`.** The URL must start with `libsql://`, `https://` or `wss://`. Local files are deliberately rejected.
- **`Cannot reach the Turso database` at startup.** Check the URL and token (`turso db tokens create <db>`) and your network connection. The server does not start without its database.

## Known limitations

- Product images go to local disk. An object-storage adapter is not included.
- Search and filtering are carried out in SQL with `LIKE`. Turso FTS5 or an external search index is the next step once listings number in the hundreds of thousands.
- Business verification is a manual review by platform admins. No GSTIN or CIN registry lookup is wired in.
- Payments are not handled. Procurement records what was agreed; payment happens outside the platform.
