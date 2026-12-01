# `src/site/`: the website's server

Runs the whole iTap website: the existing API from `src/app.js` (unchanged), the routes the website needs that weren't built yet, and the built frontend from `../frontend/dist`.

```
node src/site/site.server.js        # website + API on http://localhost:3000
```

`src/server.js` (`npm run dev`) still runs the original API by itself, exactly as before.

## What it adds

| Route | Who | What |
|---|---|---|
| `GET /api/v1/beers/:id` | public | One drink's full card (spec §4.1); reuses `getBeerById` |
| `GET /api/v1/menu/filters` | public | Styles and countries for the menu filters (spec §4.1) |
| `POST /api/v1/view-events` | public | Drink view after 3 s open; one per drink per visit (spec §3.3) |
| `POST /api/v1/booking-requests` | public | Event request form; honeypot + 5/hour rate limit |
| `POST /api/v1/auth/login` | public | Email + password sign-in. `portal` = `staff` or `manager`; each account can only use its own screen |
| `GET /api/v1/draft-board.jpg` | public | The draft board picture from the current iTap site, refreshed **once every 24 hours** |
| `GET /api/v1/site-info` | public | Trivia app address and sign-in mode for the frontend |
| `GET` / `PATCH /api/v1/admin/booking-requests` | staff | List, confirm, or decline requests |
| `GET /api/v1/admin/analytics/top-beers` | staff | Most-viewed drinks and views per day |
| `POST /api/v1/admin/me/password` | staff | Change your own password |
| `GET` / `POST` / `PATCH /api/v1/admin/staff` | manager | Add employees, reset passwords, turn accounts off and on |

The manager's draft list editor uses the **existing** staff routes (`/admin/beers`, `/admin/taps`, `/admin/breweries`, ...).

New migration: `migrations/0003_site_bookings_views_logins.sql` adds `booking_requests` and `view_events` (as designed in spec §3.3) and `staff_credentials` (password logins).

## Settings (add to `backend/.env`)

| Variable | Default | Meaning |
|---|---|---|
| `SITE_AUTH_MODE` | `local` | `local` = email + password logins (below). `dev` / `firebase` = same as the original `AUTH_MODE`. Separate from `AUTH_MODE`, so `npm run dev` keeps working. |
| `SESSION_SECRET` | dev-only value | **Required in production.** 32+ random characters, e.g. `openssl rand -hex 32` |
| `TRIVIA_URL` | `http://localhost:5050` | Where the trivia app runs (the computer at the bar, e.g. `http://192.168.1.50:5050`) |
| `DRAFT_BOARD_URL` | iTap's current picture | Source of the draft board picture |
| `DRAFT_BOARD_REFRESH_HOUR` | `11` | Hour (0–23) the picture changes each day. 11 = 11 AM, before opening |
| `SITE_TIME_ZONE` | `America/Chicago` | Time zone for the daily refresh and booking dates |
| `SITE_STATIC_DIR` | `../frontend/dist` | Built website to serve |
| `TRUST_PROXY` | unset | Set to `1` when hosted behind a proxy (Render etc.) so rate limits see real visitor addresses |

## Staff logins

Every employee and the manager has their **own** email and password. Passwords are hashed with scrypt; sign-ins last 12 hours, and changing or resetting a password signs that person out everywhere.

```
node scripts/create-staff.js --email manager@example.com --name "Manager Name" --role manager
```

Run that once for the first manager. After that, the manager adds employees in **Staff portal → Staff Accounts**.

`node scripts/seed-demo.js` loads 15 demo beers if the menu is empty (tap numbers are made up), until the real menu import (spec §6.2) is done.

## Still open

- **Manager second factor.** The proposal wants it for managers; local sign-in is password-only. `SITE_AUTH_MODE=firebase` keeps the existing second-factor check.
- **Firebase sign-in.** The Firebase path still needs iTap's Firebase project and a Firebase login screen in the frontend.
- **reCAPTCHA** on the booking form. (Booking emails to staff are done: `bookingEmail.js`, settings in `.env`, test with `node scripts/send-test-email.js`.)
- **90-day booking contact purge** job (spec §6.3) isn't scheduled yet.
- The existing API lets either role edit beers (spec §5). The website only shows the draft editor to the manager.
