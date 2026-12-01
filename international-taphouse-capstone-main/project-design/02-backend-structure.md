## Description

This document defines how the backend code is laid out and built, following the design in [01-backend-database-spec.md](./01-backend-database-spec.md). The spec says what the backend does; this says where each piece lives in the repository, the conventions every module follows, and the order it is built in. Decisions below came from a design interview on October 5, 2026.

## 1. Decisions

| Question | Decision |
|---|---|
| Where the backend lives | `backend/` at the repo root. `frontend/` is left for the React app, `project-design/` for docs. Each side has its own `package.json`. |
| Language | Plain JavaScript, ES modules. No build step. |
| Code organization | By feature module under `backend/src/modules/`, one folder per feature, matching the one-owner-per-module split in the proposal. |
| Scope of the first build pass | Scaffold plus a working foundation: config, error format, database connection, migrations for the Sprint 1 tables, auth middleware, local Docker PostgreSQL, a health check, and `GET /beers` with tests as the pattern to copy. |
| Migration tool | `node-pg-migrate` with plain `.sql` files. |
| Request validation | Zod. |
| Test database | Real PostgreSQL in Docker, exercised with Jest and Supertest. |
| Auth in local development and tests | A swappable token verifier. Production uses the Firebase Admin SDK; development and tests inject a fake that cannot be enabled when `NODE_ENV=production`. |

## 2. Directory Layout

```
backend/
├─ package.json
├─ .env.example              names of every environment variable, no real values
├─ docker-compose.yml        local PostgreSQL on port 5433
├─ jest.config.js
├─ migrations/               numbered .sql files, applied in order
│   ├─ 0001_staff_and_audit.sql
│   └─ 0002_catalog.sql
├─ scripts/
│   └─ migrate.js            npm run migrate / migrate:down
├─ src/
│   ├─ server.js             process entry: load config, connect, listen
│   ├─ app.js                createApp(): builds the Express app from its dependencies
│   ├─ config.js             reads and checks environment variables once
│   ├─ db/
│   │   ├─ pool.js           the single pg connection pool
│   │   ├─ tx.js             withTransaction(pool, fn)
│   │   └─ migrate.js        runs migrations (used by the script and the tests)
│   ├─ auth/
│   │   ├─ firebaseVerifier.js   production token verifier
│   │   └─ devVerifier.js        development and test verifier
│   ├─ middleware/
│   │   ├─ auth.js           authenticate → loadStaffUser → requireRole
│   │   ├─ validate.js       Zod schema → validated input or a 400
│   │   └─ errors.js         404 handler and the one error-response shape
│   ├─ lib/
│   │   ├─ errors.js         ApiError and its helpers
│   │   └─ audit.js          recordAudit() and diff()
│   └─ modules/
│       ├─ health/           GET /health
│       ├─ beers/            public menu and staff beer management (Joe)
│       ├─ admin/            staff router; applies auth to everything under /admin
│       ├─ taps/             tap assignment (Joe)
│       ├─ lookups/          breweries, styles, ingredients (Joe)
│       ├─ staff/            staff accounts (Joe)              not built yet
│       ├─ bookings/         (Daniel)                          not built yet
│       ├─ analytics/        (Daniel)                          not built yet
│       ├─ recommendations/  (Aidan)                           not built yet
│       └─ trivia/           (Mason, stretch)                  not built yet
└─ tests/
    ├─ globalSetup.js        creates the test database and migrates it
    ├─ helpers/              test app, database reset, row factories
    └─ *.test.js
```

## 3. Request Lifecycle

```
request
  │
  ├─ helmet, CORS allowlist, JSON body parser
  │
  ├─ /api/v1/health            → handler
  ├─ /api/v1/beers             → validate(query) → handler → queries → PostgreSQL
  ├─ /api/v1/admin/*           → authenticate → loadStaffUser → [requireRole] → validate → handler
  │
  ├─ no route matched          → 404 in the standard error shape
  └─ any thrown error          → error handler → { "error": { code, message, fields? } }
```

- `app.js` exports `createApp({ pool, verifyToken, corsOrigins })`. Nothing in it reads the environment or opens a connection, so tests build the same app with a test pool and the fake verifier.
- `server.js` is the only file that reads config, creates the pool, chooses the verifier, and listens.
- Handlers never build an error response by hand. They throw an `ApiError` and the error handler formats it, so every error matches spec §4.3.

## 4. Module Convention

Every feature module has the same three files, plus tests under `backend/tests/`. A module that does multi-step writes adds a fourth:

| File | Holds | Rule |
|---|---|---|
| `<name>.routes.js` | An exported function that takes `{ pool }` and returns an Express router. | No SQL in this file. |
| `<name>.schemas.js` | Zod schemas for the module's query strings and bodies. | Unknown fields are rejected. |
| `<name>.queries.js` | Functions that take the pool or a transaction client, plus plain arguments, and return plain rows. | The only place SQL appears. Every value is a query parameter; no string-built SQL. |
| `<name>.service.js` (optional) | Functions that own a transaction: the business rules, the writes, and the audit-log entry. | Used when a request makes more than one write. Calls `queries.js`; holds no SQL. |

A new module is mounted in one line in `app.js` (public) or `modules/admin/admin.routes.js` (staff). Anything mounted under the admin router is behind authentication without doing anything further; a manager-only route adds `requireRole('manager')`.

`modules/beers/` is the worked example to copy: `beers.routes.js` for a read-only public route, `beers.admin.routes.js` and `beers.service.js` for audited staff writes.

Conventions the foundation fixes for everyone:

- **Status codes.** `400` for input that fails its Zod schema (wrong type, out of range, unknown field), with a `fields` object. `422` is reserved for requests that are well-formed but break a business rule, such as assigning a bottle to a tap.
- **List responses.** `{ "<plural>": [...], "total": n, "limit": n, "offset": n }`.
- **Ids.** `BIGINT` columns come back from the driver as JavaScript numbers, not strings.

## 5. Local Development

```
cd backend
cp .env.example .env
npm install
npm run db:up        # PostgreSQL in Docker, port 5433
npm run migrate      # apply migrations to the dev database
npm run dev          # API on http://localhost:3000, restarts on save
npm test             # creates and migrates a separate test database, then runs Jest
```

- The dev database is `itap_dev`; tests use `itap_test`, which is dropped and recreated on every run. The test setup refuses to touch a database whose name does not end in `_test`.
- With `AUTH_MODE=dev`, a staff request is authenticated with `Authorization: Bearer dev:<firebase_uid>`, or `dev:<firebase_uid>:mfa` to simulate a manager who passed a second factor. The matching `staff_users` row still has to exist.
- `AUTH_MODE=dev` together with `NODE_ENV=production` stops the server at startup.

## 6. Build Phases

| Phase | Contents | Status |
|---|---|---|
| 0 | Repo scaffold: `backend/` package, config, `.env.example`, Docker PostgreSQL. | Done |
| 1 | Database foundation: pool, migration runner, migrations for `staff_users`, `audit_log`, and the catalog tables, test database harness. | Done |
| 2 | HTTP foundation: app factory, error shape, validation middleware, health check. | Done |
| 3 | Auth: token verifiers, `authenticate` / `loadStaffUser` / `requireRole`, `GET /admin/me`. | Done |
| 4 | Pattern endpoint: `GET /beers` with search, filters, paging, and tests. | Done |
| 5 | Staff CMS: beer, brewery, style, and ingredient endpoints; audit-log writes; tap assignment. Rules in [03-staff-cms-plan.md](./03-staff-cms-plan.md). | Done |
| 6 | Seed data and the one-time menu import from the iTap website. | Sprint 1 |
| 7 | First deploy to staging; cold-start measurement. | Sprint 1 |
| 8 | `GET /beers/:id`, `GET /menu/filters`, staff account endpoints, `booking_requests` migration. | Sprint 2 |

Later sprints follow spec §8.

## 7. Changes Applied to the Spec Doc

This document settled five things that [01-backend-database-spec.md](./01-backend-database-spec.md) had left open. All five are now applied there and in the shared copy of the spec:

1. Migrations: `node-pg-migrate` with `.sql` files (spec §10).
2. Request validation: Zod (spec §10).
3. HTTP-level tests: Supertest alongside Jest, against real PostgreSQL in Docker (spec §10).
4. A schema-validation failure returns `400`; `422` is for business rules (spec §4.3).
5. The list response envelope (spec §4.1).

## 8. Not Covered Here

- **CI.** Aidan sets up the pipeline. The backend needs it to run `npm test` in `backend/` with a PostgreSQL 16 service container.
- **Linting and formatting.** Not chosen; a team-wide decision since the frontend shares the repo.
- **The Firebase verifier is untested.** It is written but cannot be exercised until iTap's Firebase project exists (spec §9).
