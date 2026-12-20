<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="frontend/public/brand/partlink-logo-white.svg">
    <source media="(prefers-color-scheme: light)" srcset="frontend/public/brand/partlink-logo.svg">
    <img src="frontend/public/brand/partlink-logo.svg" alt="PARTLINK" height="40">
  </picture>
</p>

<p align="center">
  <strong>The right part. Without the wait.</strong><br>
  A network for finding industrial spare parts and buying them in an emergency, built for factories, suppliers, dealers and repair shops.
</p>

<p align="center">
  <img alt="Node.js 22+" src="https://img.shields.io/badge/node-22%2B-1F6F4A">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-14161A">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-14161A">
  <img alt="Express 5" src="https://img.shields.io/badge/Express-5-14161A">
  <img alt="Database: Turso" src="https://img.shields.io/badge/database-Turso%20(libSQL)-1F6F4A">
</p>

<p align="center">
  <a href="https://partlink-six.vercel.app"><strong>Live app</strong></a> ·
  <a href="https://partlink-backend.vercel.app/api/health">API health</a>
</p>

---

## Contents

- [Overview](#overview)
- [Live demo](#live-demo)
- [Features](#features)
- [Who can do what](#who-can-do-what)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Scripts](#scripts)
- [Testing](#testing)
- [Deployment](#deployment)
- [Security](#security)
- [Roadmap](#roadmap)

## Overview

When a production line stops for want of one bearing, belt, sensor or motor, every hour of downtime is expensive. Often the part is already on a shelf a few kilometres away, at a dealer, a repair shop or another plant's maintenance store, but nobody can see it.

PARTLINK makes that stock discoverable and lets a buyer get the part quickly:

1. **List.** Suppliers, dealers and repair shops publish spare-part inventory with manufacturer part numbers, technical specifications, condition and the date the stock was last confirmed.
2. **Request.** A factory describes the part it needs, its specifications, the quantity and the deadline.
3. **Match.** The matching engine compares part numbers and specifications in standard units, excludes listings that conflict with what the buyer stated, and notifies the organizations that hold matching stock.
4. **Quote and buy.** Suppliers confirm availability and send quotations. The buyer compares them side by side and accepts one. Acceptance creates a procurement record and reserves the stock in a single transaction.
5. **Fulfil.** Dispatch, receipt and completion are recorded, so every step is auditable.

## Live demo

- **App:** https://partlink-six.vercel.app. Sign up as a factory, supplier, dealer or repair shop and verify your email to use the full product.
- **API:** https://partlink-backend.vercel.app. `GET /api/health` reports database and email status.
- **Demo video:** the walkthrough video (`PARTLINK_Demo.mp4`) and its voice-over are kept out of the repository. `.gitignore` excludes video and audio files (`*.mp4`, `*.mov`, `*.webm`, `*.wav`, `*.mp3`, `*.m4a`) and the `voice/` folder, so recordings never end up in commits.

## Features

**Discovery and matching**
- Search by part number, model, manufacturer, description and technical specification
- Part numbers normalized for comparison; specifications converted to standard units (mm, V, W, A, rpm, bar, L/min, °C, Hz, kg, N·m)
- Results ranked in tiers: exact part number, full specification match, possible alternative, text only. Every result explains why it matched
- Compatibility treated as a hard rule: a listing whose stated specification conflicts with the requirement is excluded, never just ranked lower
- Stock confidence derived from the date stock was last verified: confirmed, aging or unconfirmed

**Inventory**
- Create, edit and archive listings, with specifications, condition (new, refurbished, used), pricing and visibility (network or private)
- CSV and XLSX import with column mapping, row-level validation and an error report
- **Paper register scan (optional, currently off):** photograph up to 5 pages of a handwritten or printed stock register and the rows go through the same mapping and validation steps. Lines that were hard to read are flagged for checking before import. It uses Claude through the Anthropic API and appears only when `ANTHROPIC_API_KEY` is set
- **QR part labels:** every listing gets a code (e.g. `PL-3FA92C1B`) and a printable QR label for the part or its shelf. Scanning it opens `/p/<code>`, which shows the part's details to anyone; price and stock are shown only to signed-in members
- Members can report a listing that looks wrong; reports go to the platform administrators for review
- Image uploads checked by file content, not just by the declared file type; photos are stored in the database, so they survive on hosts without a permanent disk

**Emergency procurement**
- Request lifecycle: Open → Matching → Quotations → Accepted → Fulfilment → Completed, plus cancellation and automatic expiry
- Quotation comparison, acceptance and rejection
- Accepting a quotation, creating the procurement and reserving stock happen in one transaction. Guards stop two acceptances of the same request and stop stock being sold twice
- Every procurement records its status transitions and keeps a full audit trail
- **Escalation of urgent requests:** a critical or high-urgency request that has no quotation yet widens its search radius automatically (critical after 30 and 90 minutes, high after 2 and 6 hours). Newly matched suppliers are alerted, earlier ones get a reminder, and the buyer is told by email
- Matched suppliers can be called directly from the request page

**Network and organizations**
- Supplier map (Leaflet and OpenStreetMap) showing distance, verification status, listings and how fresh each organization's stock is
- **Industrial areas:** each business can name its industrial area (MIDC Hingna, MIHAN, MIDC Bhosari and so on). The network map filters by area, and the public site shows live counts of businesses and stock for each area
- **Invite neighbouring businesses:** share an invitation link (or WhatsApp it) or have PARTLINK email a neighbouring factory, dealer or repair shop. Sign-ups through the link are pre-filled with the area and listed in Settings
- Indian PIN code lookup on address forms (India Post directory, called through the API and cached), suggesting the post office, district and state; the PIN can always be typed by hand if the lookup is slow
- Organization profiles, team invitations and role-based access control by organization type and member role
- New accounts must verify their email address before they can use inventory, requests, quotations, the network or analytics
- **Self-service account deletion** for every role (Settings → Account), confirmed with the password. If others remain, only that person's account is removed, and admin passes to the longest-standing member when needed. When the last member leaves, the business is deleted; if it has deals with other businesses it is closed and hidden instead, so their records stay intact
- Business verification and moderation tools for platform administrators

**Public site**
- Responsive marketing site with a mobile menu, privacy policy, terms of use and a cookie notice
- Search and social metadata: page titles and descriptions, Open Graph preview image, `robots.txt` and `sitemap.xml`
- Accessible colour contrast (WCAG AA) and alt text throughout

**Notifications and analytics**
- In-app notifications, with email (Brevo) for urgent matches and workflow events
- Analytics label each metric as measured or estimated and state how it was calculated

## Who can do what

Access is decided on the server by organization type; the app only uses the same list to shape its menus.

| Capability | Factory | Supplier / dealer | Repair shop | Platform admin |
| --- | :---: | :---: | :---: | :---: |
| Manage inventory, search parts | ✓ | ✓ | ✓ |  |
| Create emergency requests | ✓ |  |  |  |
| Respond to requests, send quotations | ✓ | ✓ | ✓ |  |
| View the network map | ✓ | ✓ | ✓ | ✓ |
| Analytics, report listings | ✓ | ✓ | ✓ |  |
| Verification and moderation tools |  |  |  | ✓ |

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, React Router, TanStack Query, Leaflet, IBM Plex type |
| Backend | Node.js 22, Express 5, TypeScript, Zod, pino |
| Database | [Turso](https://turso.tech) (hosted libSQL) with Drizzle ORM and SQL migrations |
| Auth | Server-side sessions in an httpOnly cookie, bcrypt password hashing |
| Files | Multer, with image checks based on file content; papaparse and exceljs for imports |
| Email | [Brevo](https://www.brevo.com) transactional email API |
| AI (optional) | Anthropic API (Claude), for reading photos of paper stock registers; off unless configured |
| Testing | Vitest, Supertest |

## Architecture

```
PARTLINK/
├── frontend/                 Single-page application
│   ├── public/brand/         Logo, symbol and favicon assets
│   └── src/
│       ├── api/              Typed API client and data hooks
│       ├── components/       UI kit, map, brand and illustrations
│       ├── features/         Pages, one folder per product area
│       ├── lib/              Formatting and label helpers
│       └── styles/           Design tokens, base, layout, components, pages
└── backend/                  REST API
    ├── migrations/           SQL migrations (Drizzle)
    ├── src/
    │   ├── config/           Validated environment configuration
    │   ├── db/               Schema, client, migration runner, demo seed
    │   ├── middleware/       Auth, CSRF, rate limiting, error handling
    │   └── modules/          auth · organizations · areas · geo · inventory · matching
    │                         requests · quotations · procurements · notifications
    │                         analytics · admin · audit
    └── tests/
        ├── unit/             Matching rules, configuration guards, email, register scan
        └── integration/      End-to-end API tests against a test database
```

All application data lives in a single hosted Turso database. The backend never falls back to a local or in-memory database. If Turso is unreachable, it fails with a clear error and returns `503` instead of switching databases.

## Getting started

### Prerequisites

- Node.js 22 or newer
- A [Turso](https://turso.tech) account and the [Turso CLI](https://docs.turso.tech/cli/introduction)

### 1. Create the database

```bash
turso db create partlink
turso db show partlink --url        # database URL
turso db tokens create partlink     # auth token
```

### 2. Configure the environment

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

Set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in `backend/.env`. See [Configuration](#configuration) for every option.

### 3. Install, migrate and seed

```bash
cd backend
npm install
npm run db:migrate
npm run db:seed          # optional demo data
cd ../frontend
npm install
```

### 4. Run

```bash
cd backend  && npm run dev      # API on http://localhost:8000
cd frontend && npm run dev      # App on http://localhost:5173
```

## Configuration

### Backend (`backend/.env`)

| Variable | Required | Description |
| --- | :---: | --- |
| `TURSO_DATABASE_URL` | ✓ | Hosted Turso URL (`libsql://…`) |
| `TURSO_AUTH_TOKEN` | ✓ | Turso auth token |
| `NODE_ENV` |  | `development`, `test` or `production`. Default `development` |
| `PORT` |  | API port. Default `8000` |
| `LOG_LEVEL` |  | pino log level (`fatal` … `trace`, or `silent`). Default `info` |
| `CORS_ORIGINS` |  | Allowed frontend origins, comma-separated |
| `APP_URL` |  | Public frontend URL, used in email links |
| `SESSION_TTL_DAYS` |  | Session lifetime in days. Default `14` |
| `COOKIE_SECURE` |  | Set to `true` when served over HTTPS |
| `ENFORCE_HTTPS` |  | Production redirects or refuses plain-HTTP requests; set `false` only to try a production build locally |
| `UPLOAD_DIR`, `MAX_UPLOAD_MB` |  | Image storage directory and upload size limit |
| `STOCK_STALE_DAYS` |  | Days after which a listing's stock counts as unconfirmed. Default `14` |
| `DOWNTIME_BASELINE_HOURS` |  | Assumed conventional sourcing time for the *estimated* downtime-avoided metric |
| `BREVO_API_KEY` |  | Brevo API key; without it emails are only written to the log. In Brevo, turn off *Authorised IPs* blocking, because hosting providers such as Vercel send from changing addresses |
| `EMAIL_FROM` |  | Sender, e.g. `PARTLINK <alerts@yourdomain.com>`; must be a verified sender in Brevo |
| `ANTHROPIC_API_KEY` |  | Optional, not set in the current deployment. Turns on the paper register photo scan on the import page; without it the option is hidden |
| `CRON_SECRET` |  | Secret for `GET /api/cron/sweep` (expiry and urgent-request escalation), called by an external scheduler with `Authorization: Bearer <secret>` |
| `TURSO_TEST_DATABASE_URL`, `TURSO_TEST_AUTH_TOKEN` |  | A separate database for integration tests |

### Frontend (`frontend/.env`)

| Variable | Description |
| --- | --- |
| `VITE_API_URL` | API origin. Leave empty in development: Vite forwards `/api` and `/uploads` to port 8000 |
| `VITE_MAP_TILE_URL` | Map tile server URL. Default: OpenStreetMap |
| `VITE_MAP_ATTRIBUTION` | Attribution text for the tile provider |
| `VITE_SITE_URL` | Public origin (`https://partlink-six.vercel.app`). Enables `sitemap.xml`, the canonical URL and absolute social-preview links at build time |
| `VITE_CONTACT_EMAIL` | Public contact address shown in the footer and legal pages |
| `VITE_PLAUSIBLE_DOMAIN`, `VITE_PLAUSIBLE_SRC` | Optional privacy-friendly analytics, loaded only after the visitor consents |

## Scripts

| Location | Command | Purpose |
| --- | --- | --- |
| `backend` | `npm run dev` | Start the API (no automatic restarts) |
| `backend` | `npm run dev:watch` | Start the API and restart it whenever a backend file is saved |
| `backend` | `npm run build` · `npm start` | Compile and run the production build |
| `backend` | `npm run db:migrate` | Apply migrations to the configured database |
| `backend` | `npm run db:generate` | Generate a migration from schema changes |
| `backend` | `npm run db:seed` | Load demo data (`-- --reset` to recreate it) |
| `backend` | `npm run admin:create` | Create the platform admin (`ADMIN_EMAIL`, `ADMIN_PASSWORD` set for that one command) |
| `backend` | `npm test` | Run the test suite |
| `backend` | `npm run typecheck` | Type-check the API |
| `frontend` | `npm run dev` | Start the development server |
| `frontend` | `npm run typecheck` | Type-check the app |
| `frontend` | `npm run build` | Type-check and build for production |
| `frontend` | `npm run preview` | Serve the production build locally |

## Testing

```bash
cd backend && npm test
```

- **Unit tests** cover part-number normalization, unit conversion, the rules for comparing specifications, the guards that reject missing or local database configuration, the Brevo email request (with `fetch` stubbed), and turning scanned register lines into importable rows.
- **Integration tests** call the real API against a separate Turso database, set through `TURSO_TEST_DATABASE_URL` and `TURSO_TEST_AUTH_TOKEN`. They cover:
  - authentication, sessions, and access control by role
  - inventory management, CSV and XLSX import, the register-scan endpoint when it is not configured, and image validation
  - matching and its exclusions
  - the complete request-to-completion workflow
  - two buyers accepting the same request at once
  - oversell protection
  - analytics and migration integrity

  The suite refuses to run against the application database. Test passwords are generated randomly on each run.

## Deployment

**API**
1. On the server, run `npm ci`, `npm run build`, `npm run db:migrate`, then `npm start`.
2. Set `NODE_ENV=production`, `COOKIE_SECURE=true`, `BREVO_API_KEY` and `EMAIL_FROM`, and set `CORS_ORIGINS` and `APP_URL` to the public frontend origin. Optionally set `CRON_SECRET` (and `ANTHROPIC_API_KEY`, only if you want the register photo scan).
3. Product photos are stored in the database. `UPLOAD_DIR` is only read for images uploaded by older versions.

Sessions are stored in the database, so you can run several API instances behind a load balancer.

On a long-running server, expiry and escalation run every 2 minutes. On serverless hosts they also run when clients poll notifications. For prompt escalation, have a scheduler call `GET /api/cron/sweep` every few minutes with the `CRON_SECRET` bearer token.

**Vercel (current setup)**
- Two projects: `partlink` (frontend, root `frontend/`) and `partlink-backend` (API, root `backend/`). The frontend rewrites `/api` and `/uploads` to the backend, so both share one origin for the session cookie.
- The API runs in the `bom1` (Mumbai) region next to the Turso database (`backend/vercel.json`).
- Environment variable changes apply only after a redeploy. When redeploying, choose the latest deployment, not an older one.
- Check `/api/health` after a deploy: `"email": {"driver": "brevo"}` means emails are being delivered; `"log"` lists the missing settings.

**Frontend**
1. Run `npm ci` and `npm run build`.
2. Serve `frontend/dist` as static files, falling back to `index.html` for client-side routes.
3. Either route `/api` and `/uploads` to the API on the same origin, or set `VITE_API_URL` to the API origin before building.

The session cookie is `SameSite=Lax`, so the frontend and API must share a registrable domain.

## Security

- Passwords are hashed with bcrypt. Sessions are random tokens, stored only as SHA-256 hashes, and sent in an `httpOnly` cookie
- Requests that change data must carry a custom client header, which blocks cross-site request forgery (CSRF); CORS accepts only listed origins
- Rate limits apply to authentication, the general API and uploads; public sign-up and password-reset forms also use a honeypot field against bots
- HTTPS is enforced in production: plain-HTTP reads are redirected with `308`, writes are refused, and HSTS is sent
- Security headers are set with Helmet; uploaded files are served with `nosniff`
- All input is validated with Zod; errors are returned in one consistent format
- Access is enforced on the server by organization type, member role, verified email and suspension status
- Admin actions and every procurement step are written to an append-only audit log
- Credentials are read only from `backend/.env`, which is excluded from version control

## Roadmap

- Object storage adapter for product images
- Full-text search index for very large catalogues
- Automated business registration lookup (GSTIN, CIN)
- WhatsApp and SMS alerts for urgent requests (a Twilio channel exists in the code but is turned off; email is used for now)
- Road-distance and delivery-time estimates
