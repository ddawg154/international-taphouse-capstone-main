# iTap backend

REST API and PostgreSQL database for iTap Reimagined.

- What it does: [`project-design/01-backend-database-spec.md`](../project-design/01-backend-database-spec.md)
- How the code is laid out and how to add a module: [`project-design/02-backend-structure.md`](../project-design/02-backend-structure.md)

## Run it locally

Needs Node 20 or newer and Docker.

```bash
cp .env.example .env
npm install
npm run db:up      # PostgreSQL in Docker on port 5433
npm run migrate    # apply migrations to the dev database
npm run dev        # http://localhost:3000/api/v1/health
npm test           # recreates the itap_test database and runs the suite
```

## Scripts

| Script | Does |
|---|---|
| `npm run dev` | Start the API and restart on file changes. |
| `npm start` | Start the API (used by the host). |
| `npm run db:up` / `db:down` | Start or stop the local PostgreSQL container. |
| `npm run migrate` | Apply all pending migrations. |
| `npm run migrate:down` | Roll back the most recent migration. |
| `npm test` | Run all tests against a real PostgreSQL test database. |
| `npm run test:coverage` | Same, with a coverage report. |

## Calling a staff endpoint locally

With `AUTH_MODE=dev`, insert a row into `staff_users` and send its `firebase_uid` as the token:

```bash
curl -H "Authorization: Bearer dev:<firebase_uid>" http://localhost:3000/api/v1/admin/me
```

Add `:mfa` to the token to act as a manager who passed a second factor.
