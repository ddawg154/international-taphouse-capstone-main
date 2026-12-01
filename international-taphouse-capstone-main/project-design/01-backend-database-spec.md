# International Taphouse — Backend & Database Development Plan

October 5, 2026 · Joe Anderson

## Description

This document specifies the backend and database design for iTap Reimagined, the web platform for International Tap House – Columbia described in the team proposal (*Team3WeissGuysProposal_Revised.pdf*, October 1, 2026). It defines the scope of the backend/database workstream, the system architecture, the PostgreSQL schema, the REST API contract, the auth model, and the sprint-by-sprint build order.

Decisions taken from the proposal are stated as settled. Design choices the proposal leaves unspecified were worked through in a design interview on October 5, 2026; the outcomes are recorded in §9. Anything still marked *proposed* has not been confirmed with the team.

## 1. Scope

**In scope — owned by this workstream (Joe Anderson):**

- PostgreSQL schema for the whole platform, with versioned migrations and seed data
- Express API scaffold: project layout, config, validation, error format, auth middleware
- Public menu API: list, search, filter, and beer detail
- Staff CMS API: create and edit beers, breweries, styles, and ingredients; change what is on a tap; archive and restore beers
- Staff accounts with `manager` / `staff` roles, and an audit log of every staff change
- One-time import of the current online menu as the starting data set (Sprint 1)
- Scheduled purge of booking contact details 90 days after the event

**In scope — tables and shared plumbing only; feature logic is owned by others:**

| Module | Owner | What this workstream provides |
| --- | --- | --- |
| Recommendations | Aidan Shostak | Beer attribute data, the fixed ingredient list, and a single query that returns every beer with its features. Vector building and scoring are Aidan's. |
| Booking | Daniel Hasberger | `booking_requests` table, the shared auth middleware for the staff-side routes, and the retention purge. Form handling, reCAPTCHA, and email are Daniel's. |
| Analytics | Daniel Hasberger | `view_events` table, its indexes, and the dedupe constraint. Logging endpoint and dashboard queries are Daniel's. |
| Trivia (stretch) | Mason Karch | `trivia_*` tables, added in Sprint 4 only if the core features are on schedule. |
| Frontend | Carter Maupin | The API contract in §4, kept current as endpoints land. |

**Explicitly out of scope (per the proposal):**

- Customer accounts or logins
- Payments, deposits, or any stored payment data
- Automatic event scheduling or availability checking; a booking is a request that staff confirm by hand
- Third-party analytics tools
- Locations other than Columbia
- Integration with the Passport rewards program
- The React frontend and the staff portal UI

## 2. System Architecture

```
Customer browser / Staff browser
      │  React SPA (Firebase Hosting)
      │
      │  HTTPS  /api/v1/...
      │  staff requests add  Authorization: Bearer <Firebase ID token>
      ▼
Express API (Node.js, hosted on Render)
      ├─ public routes   menu, beer detail, recommendations, view events, booking requests
      ├─ staff routes    verifyFirebaseToken → loadStaffUser → requireRole
      ├─ Socket.IO       trivia leaderboard (stretch, Sprint 4)
      │
      ├──▶ PostgreSQL            beers, breweries, styles, ingredients, beer_ingredients,
      │                          staff_users, audit_log, booking_requests, view_events, trivia_*
      ├──▶ Firebase Admin SDK    verifies staff ID tokens, creates and disables staff logins
      ├──▶ Email service         booking notification to iTap staff
      └──▶ reCAPTCHA verify      booking form submissions

Scheduled job (daily) ──▶ PostgreSQL   null out booking contact details 90 days after the event
```

Components:

- **React frontend** — one site for customers and staff, on Firebase Hosting. It never talks to the database directly; everything goes through the API.
- **Express API** — a single Node.js service. Public routes need no login. Staff routes sit behind three middleware steps: verify the Firebase ID token, load the matching `staff_users` row, check the role.
- **PostgreSQL** — one database, the system of record for all five features. The API is its only client.
- **Firebase Authentication** — holds staff credentials and issues ID tokens. It answers "who is this"; the `staff_users` table answers "what may they do" (§5).
- **Email service and reCAPTCHA** — used by the booking module only.
- **Scheduled job** — a daily script that enforces the 90-day booking retention rule (§6).
- **Socket.IO** — attached to the same Express server for trivia. Not built until Sprint 4.

## 3. Database Schema (PostgreSQL)

The proposal names the data to store (beers, breweries, bookings, view events, trivia scores) but not the tables. Everything in this section is *proposed* and is the Sprint 0 schema deliverable in written form.

Conventions: `snake_case` names; `id` is a `BIGINT` identity primary key unless noted; every table has `created_at TIMESTAMPTZ DEFAULT now()`; closed value sets use `CHECK` constraints; foreign keys are `ON DELETE RESTRICT` so a beer's brewery or style cannot be deleted out from under it.

```
breweries 1──* beers *──1 styles
                 │
                 ├──* beer_ingredients *──1 ingredients
                 └──* view_events

staff_users 1──* audit_log
staff_users 1──* beers             (updated_by)
staff_users 1──* booking_requests  (handled_by)
```

### 3.1 Catalog tables

**`beers`** — one row per beer per serving type. The centre of the schema; the menu, drink detail cards, recommendations, and analytics all read it.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | BIGINT PK |  |
| `name` | TEXT, NOT NULL | As printed on the menu. |
| `brewery_id` | BIGINT FK → `breweries` | NOT NULL. Also the source of the beer's country of origin; there is no country column on `beers`. |
| `style_id` | BIGINT FK → `styles` | Nullable until staff fill it in after import. |
| `abv` | NUMERIC(4,2) | Percent. `CHECK (abv >= 0 AND abv <= 70)`. |
| `history` | TEXT | The short history shown on the detail card. Nullable until filled in. |
| `serving_type` | TEXT | `draft` \| `bottle`. `CHECK` enforced. A beer sold both ways is two rows. |
| `status` | TEXT | `available` \| `archived`. `CHECK` enforced. See §6 for the lifecycle. |
| `tap_number` | SMALLINT | Nullable. `CHECK (tap_number BETWEEN 1 AND 59)`. Partial unique index where not null, so one tap holds one beer. Must be null unless `serving_type = 'draft'` and `status = 'available'`. |
| `details_complete` | BOOLEAN | False for imported rows missing style, ingredients, or history. Drives the staff tool's "needs details" list. |
| `archived_at` | TIMESTAMPTZ | Null while available. |
| `updated_at` | TIMESTAMPTZ |  |
| `updated_by` | BIGINT FK → `staff_users` | Nullable; null for imported rows. |

Unique on (`brewery_id`, `name`, `serving_type`) so the "pick an existing beer" flow cannot create duplicates.

**`breweries`**

| Column | Type | Notes |
| --- | --- | --- |
| `id` | BIGINT PK |  |
| `name` | TEXT, UNIQUE |  |
| `country_code` | CHAR(2) | ISO 3166-1, NOT NULL. Every beer takes its country of origin from its brewery. |
| `city` | TEXT | Nullable. |
| `website_url` | TEXT | Nullable. |

**`styles`** — the 22 styles the current menu sorts by.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | BIGINT PK |  |
| `name` | TEXT, UNIQUE |  |
| `description` | TEXT | Nullable. One or two lines for newcomers. |

**`ingredients`** — the fixed list the proposal says is maintained in the staff tool. Free-text ingredients are not allowed, because the recommendation vector needs a stable set. The list is mid-level, roughly 40 to 60 entries such as "wheat malt", "citrus hops", "Belgian yeast", "coffee", and "lactose": specific enough to separate beers, short enough for staff to fill in quickly.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | BIGINT PK |  |
| `name` | TEXT, UNIQUE |  |
| `category` | TEXT | `malt` \| `hop` \| `yeast` \| `adjunct` \| `other`. |
| `is_active` | BOOLEAN | Retired ingredients are hidden from the form, not deleted. |

**`beer_ingredients`** — join table. Primary key (`beer_id`, `ingredient_id`); `beer_id` cascades on delete.

### 3.2 Staff and audit tables

**`staff_users`**

| Column | Type | Notes |
| --- | --- | --- |
| `id` | BIGINT PK |  |
| `firebase_uid` | TEXT, UNIQUE | Links the row to the Firebase Authentication account. |
| `email` | TEXT, UNIQUE |  |
| `display_name` | TEXT |  |
| `role` | TEXT | `manager` \| `staff`. `CHECK` enforced. |
| `is_active` | BOOLEAN | False removes access without deleting history. |
| `deactivated_at` | TIMESTAMPTZ | Nullable. |

**`audit_log`** — implements the proposal's requirement that every change can be traced to the account that made it. Append-only; the API has no update or delete path for it.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | BIGINT PK |  |
| `staff_user_id` | BIGINT FK → `staff_users` |  |
| `action` | TEXT | e.g. `beer.create`, `beer.update`, `tap.assign`, `beer.archive`, `staff.deactivate`. |
| `entity_type` | TEXT | `beer`, `brewery`, `style`, `ingredient`, `staff_user`, `booking_request`. |
| `entity_id` | BIGINT |  |
| `changes` | JSONB | Before and after values of the fields that changed. |

### 3.3 Tables supporting other modules

Column lists here are a starting point for the module owners to adjust.

**`booking_requests`** (Daniel) — fields match the proposal's interim list: date, time, party size, event type, contact information.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | BIGINT PK |  |
| `event_date` | DATE |  |
| `start_time` | TIME |  |
| `party_size` | INTEGER | `CHECK (party_size > 0)`. |
| `event_type` | TEXT |  |
| `contact_name`, `contact_email`, `contact_phone` | TEXT | Set to null by the retention purge (§6). |
| `notes` | TEXT | Nullable. Also nulled by the purge, since customers may type contact details into it. |
| `status` | TEXT | `new` \| `confirmed` \| `declined` \| `cancelled`. |
| `handled_by` | BIGINT FK → `staff_users` | Nullable. |
| `contact_purged_at` | TIMESTAMPTZ | Null until purged. |

**`view_events`** (Daniel) — one row per counted view. No names, emails, IP addresses, or user agents.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | BIGINT PK |  |
| `beer_id` | BIGINT FK → `beers` |  |
| `visit_id` | UUID | Random id the browser generates per visit and discards afterwards. |
| `viewed_at` | TIMESTAMPTZ |  |

Unique on (`visit_id`, `beer_id`). That makes "ignore repeat views of the same beer within one visit" a database guarantee. The three-second rule is enforced in the browser, which only sends the event after the card has been open that long.

**`trivia_questions`, `trivia_scores`** (Mason, stretch) — not designed yet. Added by migration in Sprint 4 if trivia goes ahead.

### 3.4 Indexes

| Index | Supports |
| --- | --- |
| `beers (status, serving_type)` | The default menu query: everything currently available, on tap first. |
| `beers (style_id)`, `beers (brewery_id)`, `breweries (country_code)` | Menu filters. |
| Trigram index on `beers.name` and `breweries.name` (`pg_trgm`) | The search bar, including partial and misspelled names. |
| `view_events (beer_id, viewed_at)` | "Most viewed beers in a date range" on the dashboard. |
| `booking_requests (event_date)` | Staff booking list and the retention purge. |

### 3.5 Migrations and seed data

- Schema changes go through numbered migration files checked into the repository. Nobody edits the staging or production database by hand.
- Seed data: the 22 styles, a starter ingredient list, and one manager account so the first login is possible.
- CI runs every migration against an empty database on each pull request, so a broken migration fails review instead of staging.

## 4. API Contract

The proposal fixes the style (REST over HTTPS, Node.js and Express) but not the routes. The routes below are *proposed* and are the Sprint 0 API-contract deliverable. All paths are under `/api/v1`. Requests and responses are JSON.

### 4.1 Public endpoints (no login)

| Method and path | Owner | Purpose |
| --- | --- | --- |
| `GET /beers` | Joe | Menu list with search and filters. |
| `GET /beers/:id` | Joe | One beer's full detail for the drink card. |
| `GET /menu/filters` | Joe | The styles, countries, and breweries that have at least one matching beer, for the filter controls. |
| `POST /recommendations` | Aidan | Body `{ "beer_ids": [1–3 ids] }`. Returns the five highest-scoring available beers, at most two per brewery. |
| `POST /view-events` | Daniel | Body `{ "beer_id", "visit_id" }`. Returns `204`. A repeat for the same pair is silently ignored. |
| `POST /booking-requests` | Daniel | Booking form submission, including the reCAPTCHA token. |

### `GET /beers`

| Query parameter | Default | Notes |
| --- | --- | --- |
| `status` | `available` | `available` \| `archived`. Archived beers are browsable but never the default. |
| `serving_type` | both | `draft` \| `bottle`. |
| `style_id`, `brewery_id`, `country_code` | – | Filters; combine with AND. |
| `q` | – | Search text matched against beer name and brewery name. |
| `limit`, `offset` | `100`, `0` | The 59 taps fit in one page; the roughly 500 bottles page. |

Sorted with draft beers first by `tap_number`, then bottles by name. The list response carries only what a menu row shows (`id`, `name`, brewery name, style name, `country_code`, `abv`, `serving_type`, `tap_number`), to keep the payload small for the 2.5-second load target.

The response is `{ "beers": [...], "total": n, "limit": n, "offset": n }`. Every paged list endpoint uses the same envelope with its own plural key. The staff lookup lists (breweries, styles, ingredients) are unpaged and return only the plural key and `total`.

### `GET /beers/:id`

```json
{
  "id": 212,
  "name": "Weihenstephaner Hefeweissbier",
  "brewery": {
    "id": 31,
    "name": "Bayerische Staatsbrauerei Weihenstephan",
    "country_code": "DE"
  },
  "style": { "id": 7, "name": "Hefeweizen" },
  "abv": 5.4,
  "serving_type": "draft",
  "status": "available",
  "tap_number": 14,
  "ingredients": [
    { "id": 3, "name": "Wheat malt", "category": "malt" },
    { "id": 41, "name": "Hallertau hops", "category": "hop" }
  ],
  "history": "...",
  "details_complete": true
}
```

Archived beers return the same shape with `"status": "archived"` and `"tap_number": null`, so the frontend can label them "not currently available".

### 4.2 Staff endpoints

**Auth:** `Authorization: Bearer <Firebase ID token>` on every request (§5). "Staff" means either role.

| Method and path | Role | Purpose |
| --- | --- | --- |
| `GET /admin/me` | Staff | The caller's own `staff_users` row; the portal uses it to decide which screens to show. |
| `GET /admin/beers` | Staff | Same filters as the public list, plus `details_complete=false` for the "needs details" queue. `GET /admin/beers/:id` returns one full beer object for the edit form. |
| `POST /admin/beers` | Staff | Create a new beer. |
| `PATCH /admin/beers/:id` | Staff | Edit a beer's details: name, brewery, style, ABV, history, ingredients, and serving type. Serving type cannot change while the beer is on a tap. Status and tap number change only through the tap and archive endpoints. |
| `PUT /admin/taps/:tap_number` | Staff | Put a beer on a tap. The keg-change operation; see below. |
| `DELETE /admin/taps/:tap_number` | Staff | Empty a tap without replacing it. The beer that was on it is archived. |
| `POST /admin/beers/:id/archive`, `.../restore` | Staff | Move a bottle (or an untapped draft) in and out of the archive. Archiving a beer that is on a tap is rejected with `422`; empty the tap instead. |
| `GET`, `POST`, `PATCH` on `/admin/breweries`, `/admin/styles`, `/admin/ingredients` | Staff | Maintain the lookup lists. |
| `GET /admin/booking-requests`, `PATCH /admin/booking-requests/:id` | Staff | Daniel's module: list requests, set status. |
| `GET /admin/analytics/top-beers` | Staff | Daniel's module: view counts per beer for a `from`/`to` date range. |
| `GET /admin/staff`, `POST /admin/staff`, `PATCH /admin/staff/:id` | Manager | List, add, change role, deactivate. |
| `GET /admin/audit-log` | Manager | Recent changes, filterable by staff member or entity. |

### `POST /admin/beers`

```json
{
  "name": "Weihenstephaner Hefeweissbier",
  "brewery_id": 31,
  "style_id": 7,
  "abv": 5.4,
  "serving_type": "draft",
  "ingredient_ids": [3, 41],
  "history": "..."
}
```

Returns `201` with the full beer object. `name`, `brewery_id`, `serving_type`, and `abv` are required; the rest may be filled in later, and `details_complete` is computed by the server, never sent by the client. A duplicate (`brewery_id`, `name`, `serving_type`) returns `409` with the existing beer's id, so the form can offer "use the existing one".

### `PUT /admin/taps/:tap_number`

Body: `{ "beer_id": 212 }`. In one database transaction:

1. The beer currently on that tap, if any, gets `tap_number = null`, `status = 'archived'`, and `archived_at = now()`.
2. The incoming beer gets `status = 'available'` and `tap_number` set. A beer already on another tap is rejected with `422` and nothing changes. It must be a `draft` row.
3. Both changes are written to `audit_log`.

Returns the incoming and outgoing beers. This is the single call behind the proposal's "when a keg changes, a staff member can pick an existing beer" flow. For a brand-new beer the portal calls `POST /admin/beers` first, then this.

### 4.3 Errors

Every error uses one shape:

```json
{
  "error": {
    "code": "validation_failed",
    "message": "abv must be between 0 and 70",
    "fields": { "abv": "must be between 0 and 70" }
  }
}
```

| Status | When |
| --- | --- |
| `400` | Malformed JSON, or input that fails validation: wrong type, out of range, or an unknown field. Validation failures include a fields object naming each bad field. |
| `401` | Missing, expired, or invalid ID token. |
| `403` | Valid token, but the account is inactive, lacks the role, or is a manager without a second factor. |
| `404` | No such beer, tap, or staff member. |
| `409` | Duplicate beer, brewery, style, or ingredient. The error body carries `existing_id`, the id of the row that already exists. |
| `422` | Passes validation but breaks a business rule, e.g. assigning a bottle to a tap. |
| `429` | Rate limit hit on a public write endpoint. |

## 5. Authentication, Authorization and Security

The proposal settles the model: individual staff accounts through Firebase Authentication, a `manager` or `staff` role on each, multi-factor authentication for managers, and a backend check of token and role on every staff request. This section says how the backend implements it.

**Request flow for any `/admin` route:**

1. `verifyFirebaseToken` — the Firebase Admin SDK verifies the ID token's signature and expiry. Failure returns `401`.
2. `loadStaffUser` — look up `staff_users` by the token's `uid`. No row, or `is_active = false`, returns `403`.
3. `requireRole` — compare the row's `role` with what the route needs. For manager-only routes, also require that the token shows a second sign-in factor. Failure returns `403`.
4. The handler runs, and any write is recorded in `audit_log` with the staff member's id.

**Where the role lives:** in the `staff_users` table, not in Firebase custom claims. A role change or deactivation then takes effect on the next request, instead of waiting up to an hour for the old token to expire. The cost is one small lookup per staff request.

| Action | Staff | Manager |
| --- | --- | --- |
| Add and edit beers, breweries, styles, ingredients | ✓ | ✓ |
| Change what is on a tap; archive and restore | ✓ | ✓ |
| View booking requests and set their status | ✓ | ✓ |
| View analytics | ✓ | ✓ |
| Add, deactivate, or change the role of staff accounts | – | ✓ |
| View the audit log | – | ✓ |

**Account lifecycle:** a manager adds a staff member in the portal through `POST /admin/staff`. The backend creates the Firebase login with the Admin SDK and inserts the `staff_users` row in the same request, and the new person sets their own password from an emailed link. Nobody needs the Firebase console for day-to-day account management. Deactivating sets `is_active = false`, disables the Firebase login, and revokes its refresh tokens. The first manager account is created by the seed script.

**Manager second factor:** an authenticator app (time-based codes), not SMS. Whether this needs a Firebase plan upgrade is still to verify (§9).

**Security controls the proposal commits to, and where the backend meets them:**

| Commitment | Backend implementation |
| --- | --- |
| Check every staff request's token and role | The three middleware steps above, applied to the whole `/admin` router so a new route cannot be left unprotected by accident. |
| Validate all public input on the server | A schema per endpoint, checked before the handler runs. Unknown fields are rejected. |
| Parameterized queries to prevent SQL injection | Every query passes values as parameters. No SQL is built by string concatenation, including the search and filter queries. |
| reCAPTCHA on the booking form | The token is verified server-side before the row is inserted (Daniel's module). |
| HTTPS for all traffic | Provided by Firebase Hosting and the API host. The API accepts cross-origin requests only from the site's own origins. |
| Secrets in environment variables | Database URL, Firebase service-account key, email key, and reCAPTCHA secret are read from the environment. The repository holds a `.env.example` with names only. |
| No personal information in view events | `view_events` has no column that could hold any (§3.3). |
| Delete booking contact details 90 days after the event | The daily purge in §6. |
| No payment data, no customer accounts | No tables exist for either. |

*Proposed additions:* rate limiting on `POST /booking-requests`, `/view-events`, and `/recommendations`, and standard security headers on all responses.

## 6. Menu Lifecycle, Data Import and Retention

### 6.1 Beer lifecycle

The proposal decided that a beer rotating off tap moves to an archive rather than disappearing. In schema terms:

| State | `status` | `tap_number` | Public menu | Selectable as a recommendation starting point | Can be recommended |
| --- | --- | --- | --- | --- | --- |
| On tap | `available` | 1–59 | Yes | Yes | Yes |
| Bottle in stock | `available` | null | Yes | Yes | Yes |
| Archived | `archived` | null | Archive view only | Yes | No |

Rows are never deleted through the API. Archiving keeps view history and recommendation data intact, and bringing a beer back is a single tap assignment (§4.2) with its details already filled in.

### 6.2 Initial data import (Sprint 1)

The proposal assigns this to Joe: import the current online menu as the starting data set, then have iTap staff fill in missing details through the staff tool, beginning with the beers on tap.

- **Source:** the current public iTap Columbia menu at [internationaltaphouse.com/columbia](https://www.internationaltaphouse.com/columbia). A one-off script reads the menu pages and loads breweries first, then beers.
- **What it yields:** name, brewery, country, and ABV, plus the style each beer is listed under. Ingredients and history do not exist anywhere yet, so every imported beer starts with `details_complete = false`.
- **Country goes on the brewery.** If the site lists one brewery under two countries, the script loads the first and reports the conflict for a person to settle, instead of guessing.
- **Re-runnable:** it matches on (`brewery`, `name`, `serving_type`) and skips rows that already exist, so it can be run again if the menu changes before launch.
- **Order of work:** the 59 taps first, the roughly 500 bottles second. The site is usable with taps alone.
- **One-time only.** After Sprint 1 the staff tool is the only way beers enter the database; the script is not a sync.

### 6.3 Booking contact retention

A daily job nulls `contact_name`, `contact_email`, `contact_phone`, and `notes` on every `booking_requests` row whose `event_date` is more than 90 days past, and sets `contact_purged_at`. The row itself stays, so staff keep a count of past events by date, type, and party size without holding anyone's contact details.

It runs as a scheduled GitHub Actions workflow that calls the purge script. The workflow holds the database URL as a repository secret, so the repository has to stay under iTap's control after hand-off.

### 6.4 Backups

A second scheduled GitHub Actions workflow runs `pg_dump` once a week and saves the file to storage iTap owns, keeping the most recent few. It does not depend on what the database host's free plan includes. A full restore from one of these files is rehearsed once in Sprint 5 and written up in the hand-off guide.

## 7. Testing and Deployment

### 7.1 Testing

Pass criteria come from the proposal's Testing Plans; this table lists what the backend has to do to meet them.

| Level | Proposal criterion | Backend coverage |
| --- | --- | --- |
| Unit (Jest) | All pass; at least 70% coverage of backend and recommendation code | Input validation per endpoint, `details_complete` computation, tap-assignment rules, role checks. |
| Integration | All pass on staging before each sprint demo | Each endpoint run against a real PostgreSQL test database: create a beer and read it back on the public menu; assign a tap and confirm the outgoing beer is archived; reject a staff-role token on a manager route; confirm a duplicate view event is not counted. |
| Load (k6) | 50 browsing users plus 50 trivia players; menu loads in 2.5 seconds or less; under 1% errors | `GET /beers` and `GET /beers/:id` under the 50-user script, against staging with the full imported data set. |
| Automatic | No merge while any test is failing | Backend tests and a run of all migrations against an empty database on every pull request. |
| Staff walkthrough | A staff member adds a new beer unaided in 3 minutes or less | Drives the API design: one create call, brewery and ingredients picked from lists, duplicates caught with a clear message. |

Aidan sets up the CI pipeline and coordinates the overall test plan; the backend test suite plugs into it.

### 7.2 Environments

| Environment | API | Database | Used for |
| --- | --- | --- | --- |
| Local | Node on the developer's laptop | PostgreSQL in Docker, seeded | Day-to-day development. |
| Staging | Free tier (Render per the proposal) | Dedicated free-tier PostgreSQL host, separate from the API host | Sprint demos, integration and load tests, the in-bar pilot. |
| Production | Free tier unless the cold-start measurement says otherwise | Separate database on the same PostgreSQL host | Final delivery in Sprint 6. |

**API hosting rule:** start free, measure, then decide. In Sprint 1, measure how long the staging API takes to answer `GET /beers` after sitting idle. If that misses the 2.5-second menu target, production moves to a small always-on plan, inside the $0–$20 per month the proposal budgets.

**Database hosting:** a provider whose free tier is meant to persist, such as Neon or Supabase, chosen after checking current terms (§9).

**Ownership:** the Firebase project, API host, database, and email service are created under an iTap-controlled account from the start, with the team added as collaborators. Nothing has to be transferred in Sprint 6.

Staging and production never share a database. Migrations run automatically on deploy, staging first.

## 8. Sprint Plan

Dates and sprint themes are the proposal's. The backend column is this workstream's share of each sprint, ordered so that nobody else is waiting on a table or endpoint.

| Sprint | Dates (2026) | Backend and database deliverables | Unblocks |
| --- | --- | --- | --- |
| 0 | Sep 14 – Sep 30 | Schema and entity-relationship design (§3); API contract (§4). | Everyone. |
| 1 | Oct 1 – Oct 14 | Cloud accounts created under iTap ownership; API scaffold and error format; migrations for the catalog, `staff_users`, and `audit_log`; seed data; auth middleware; staff beer, brewery, style, and ingredient endpoints; tap assignment; `GET /beers`; import of the 59 taps from the current website; first deploy to staging; cold-start measurement. | Carter's menu UI and staff CMS screens. |
| 2 | Oct 15 – Oct 28 | `GET /beers/:id` with ingredients and history; search and filters; `GET /menu/filters`; `booking_requests` migration; staff account endpoints; import of the bottle list. | Carter's drink detail cards; Daniel's booking backend. |
| 3 | Oct 29 – Nov 11 | `view_events` migration, indexes, and dedupe constraint; the beers-with-features query for the recommendation engine; booking retention purge workflow; audit-log endpoint. | Daniel's click logging and dashboard; Aidan's recommendation prototype. |
| 4 | Nov 12 – Nov 25 | Trivia tables if trivia goes ahead; otherwise finish anything open from Sprints 1–3. Query tuning against the full data set; unit coverage to 70%. | Mason's trivia module; Aidan's recommendation v2. |
| 5 | Nov 26 – Dec 9 | Integration fixes; k6 menu load test; production database provisioned and a full migration rehearsed on it; weekly backup workflow live and one restore rehearsed. | Integrated staging build and the in-bar pilot. |
| 6 | Dec 10 – Dec 16 | Production deploy; backend section of the staff hand-off guide: how to add a manager, run a migration, restore a backup, and rotate a secret. | Final delivery. |

Sprint 1 is the critical one. The staff tool is what lets iTap employees start entering beer details, and the proposal's first listed challenge depends on that starting early.

## 9. Open Questions / Deferred Decisions

**Resolved in the design interview (October 5, 2026):**

| Question | Decision | Where |
| --- | --- | --- |
| A beer sold on draft and in bottles | Two `beers` rows, one per serving type. | §3.1 |
| Where country of origin lives | On the brewery only. No country column on `beers`. | §3.1 |
| Enforcing one counted view per beer per visit | Random `visit_id` stored in `view_events`, with a unique constraint. | §3.3 |
| Ingredient list granularity | Mid-level, roughly 40 to 60 entries. | §3.1 |
| Query layer | Plain parameterized SQL through the `pg` driver. No ORM. | §10 |
| Source of truth for staff role | The `staff_users` table. | §5 |
| Creating staff accounts | A manager adds them in the portal; the backend creates the login. | §5 |
| Booking contact purge | Scheduled GitHub Actions workflow. | §6.3 |
| API hosting | Free tier, measure cold start in Sprint 1, pay only if the menu target is missed. | §7.2 |
| Database hosting | A dedicated free PostgreSQL host, separate from the API host. | §7.2 |
| Account ownership | iTap-owned from the start. | §7.2 |
| Manager second factor | Authenticator app. | §5 |
| Initial menu data | Taken from the current iTap Columbia website in Sprint 1. | §6.2 |
| Backups | Weekly `pg_dump` to iTap-owned storage. | §6.4 |
| Audit-log retention | Kept indefinitely. | §3.2 |

**Follow-ups these decisions create:**

1. **Country on the brewery affects recommendations.** Aidan's country feature (weight 0.10) has to be read through the brewery. A beer brewed under licence in a different country cannot be represented; it takes its brewery's country.
2. **Country on the brewery affects the import.** The website lists country per beer, so the script has to reconcile it per brewery (§6.2).
3. **`visit_id` and ingredient granularity were decided here but sit in other people's modules.** Daniel (analytics) and Aidan (recommendations) should confirm before the Sprint 3 migrations.
4. **Two repository secrets outlive the semester.** The purge and backup workflows both need the database URL, so the GitHub repository must end up under iTap's control too.
5. **iTap has to create an account in Sprint 1.** Owning the cloud accounts from the start needs one iTap-controlled email set up before the first staging deploy.

**Still to verify before Sprint 1 ends:**

- **Which PostgreSQL host.** Compare current free-tier terms (storage cap, expiry, sleep behaviour, connection limits) for the candidates and pick one.
- **Authenticator-app MFA on Firebase.** Check whether it is available on the free Firebase Authentication plan or requires an upgrade, and what that costs at iTap's scale.
- **Cold-start time.** The measurement that decides whether production API hosting stays free (§7.2).
- **Backup storage location.** Which iTap-owned storage the weekly dump is written to.
- **Menu page structure.** Whether the public menu pages can be read reliably by a script, and whether tap numbers appear on them or have to be entered by staff.

**Waiting on other people:**

- **Booking fields.** Date, time, party size, event type, and contact information are interim. Daniel reviews the form with iTap management in Sprint 2; the `booking_requests` columns follow that review.
- **ABV range boundaries.** Aidan sets the ranges the recommendation vector uses. They are computed from `abv` at scoring time, so no schema change either way.
- **Seed ingredient list.** The granularity is decided; the actual 40 to 60 names need Aidan's sign-off before they are seeded.
- **Feature priority.** The proposal's five features are confirmed with iTap management in Sprint 1. A change in priority reorders §8.
- **Trivia tables.** Not designed until the Sprint 4 go/no-go.

**Deferred:**

- Customer ratings of recommendations: a stretch goal in the proposal; no table until it is scheduled.
- Tap count: `tap_number` is capped at 59 by a constraint; changing it is a one-line migration.
- Rate-limit thresholds on the public write endpoints: set once real traffic from the pilot is visible.

## 10. Technology Stack

From the proposal:

- Language and runtime: JavaScript on Node.js
- API framework: Express (REST)
- Database: PostgreSQL
- Staff authentication: Firebase Authentication, verified server-side with the Firebase Admin SDK
- Frontend (not this workstream): React on Firebase Hosting
- API and database hosting: free-tier cloud services, Render named as the example
- Realtime (stretch): Socket.IO
- Testing: Jest, k6
- Source control and CI: GitHub

Decided for this workstream:

- Database access: `pg` driver with hand-written parameterized SQL
- Database hosting: a dedicated free-tier PostgreSQL provider, separate from the API host
- Scheduled jobs (booking purge, weekly backup): GitHub Actions
- Manager second factor: authenticator app
- Local database: PostgreSQL in Docker

Decided in the backend structure interview (October 5, 2026; see `project-design/02-backend-structure.md` in the repository):

- Migrations: `node-pg-migrate` with plain `.sql` files
- Request validation: Zod
- Tests: Jest and Supertest against a real PostgreSQL database in Docker
- Code layout: plain JavaScript (ES modules), one folder per feature module under `backend/`
