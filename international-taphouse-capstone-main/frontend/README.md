# iTap Columbia website

React site in the trivia app's chalkboard theme. It imports `itap-trivia/static/css/chalk.css` directly, so the site and trivia always match. It works on phones, tablets, and computers.

| Page | What's there |
|---|---|
| `/` | Home: hours, today's draft board, trivia, about, links |
| `/menu` | On Draft / Bottles / Rotated Off, search, style and country filters. Tap a drink for ABV, ingredients, brewery, country, and history |
| `/book` | Event request form (date, time, party size, event type, contact). No payment |
| `/trivia` | **Player** → trivia join screen. **Admin** → password → trivia host panel |
| `/quiz` | The Drink Finder: a quiz, or "I already like something". Reads the live menu (on tap, bottles and rotated off) from the API; rotated-off drinks can be picked as something you like but are never recommended. The matching code is `src/lib/drinkFinder.js` |
| `/quiz.html` | The original standalone quiz page (copied from `../Drink Finder Quiz` at build time). It has its own built-in menu and is no longer linked from the site |
| `/staff/login` | Separate **Employee** and **Manager** sign-in |
| `/staff` | **Employee** (password only): Event Calendar, Suggestions (drink requests and ideas for the bar), Analytics. **Manager** (itaprsaylor@gmail.com): Booking Requests, Event Calendar, Suggestions from staff, Draft List, Bottle List, Analytics, Staff Accounts. **Menu Editor** (password only): Draft List and Bottle List. All three logins are created by `backend/scripts/create-default-logins.js` |

## Run everything on your computer

You need Node 20+, Docker (for PostgreSQL), and Python 3.

```bash
# 1. Database + API
cd backend
npm install
cp .env.example .env            # first time only
npm run db:up
npm run migrate
node scripts/import-drinks.js   # the full iTap drink list (backend/data/itap-drinks.json)
node scripts/create-default-logins.js   # Manager, Employee and Menu Editor logins
node scripts/create-staff.js --email you@example.com --name "Your Name" --role manager

# 2. Website
cd ../frontend
npm install
npm run build

# 3. Start the site (serves the website and the API)
cd ../backend
node src/site/site.server.js    # → http://localhost:3000

# 4. Trivia (another terminal), as in itap-trivia/README.md
cd ../itap-trivia && python3 app.py
```

While working on the frontend, `npm run dev` here rebuilds on save and serves http://localhost:5173 (with `/api` forwarded to :3000). Use `node --watch src/site/site.server.js` for the API.

## Deploying

- **Website:** `API_BASE=https://<your-api-host> npm run build`, then `firebase deploy` from this folder (`firebase.json` is included).
- **API:** run `node src/site/site.server.js` on the API host with `NODE_ENV=production`, `SESSION_SECRET`, `CORS_ORIGINS=<website address>`, `TRIVIA_URL`, and `TRUST_PROXY=1`. Settings are listed in `backend/src/site/README.md`.

## Good to know

- **Draft board picture** changes once every 24 hours, at 11 AM Central. It's the same picture the current iTap site uses. The API fetches it so it also works on an https site. The searchable menu updates instantly when the manager changes a tap.
- **Trivia** runs on a computer at the bar, so Player/Admin only work on the bar's Wi-Fi. Set `TRIVIA_URL` to that computer's address. If the website is on https and trivia is on plain http, the browser may warn before sending the admin password.
- **Analytics** counts a drink view when a card stays open 3+ seconds, once per drink per visit, with no personal info (proposal rule).
