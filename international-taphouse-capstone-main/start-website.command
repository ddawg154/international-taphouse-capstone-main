#!/bin/bash
# Double-click to set up (first time) and start the iTap website:
#   database (Docker) → API + website on http://localhost:3000, trivia on :5050.
# Press Ctrl+C in this window to stop everything.
cd "$(dirname "$0")" || exit 1
ROOT="$(pwd)"
# Open this project in VS Code.
open -a "Visual Studio Code" "$ROOT" 2>/dev/null || true
say() { printf '\n\033[1;33m== %s\033[0m\n' "$1"; }
fail() { printf '\n\033[1;31m%s\033[0m\n' "$1"; read -r -p "Press Return to close."; exit 1; }

say "Checking tools"
command -v node >/dev/null || fail "Node.js isn't installed. Get the LTS version from https://nodejs.org and run this again."
NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]')
[ "$NODE_MAJOR" -ge 20 ] || fail "Node.js 20 or newer is needed (you have $(node -v)). Update from https://nodejs.org."
command -v docker >/dev/null || fail "Docker isn't installed. Install Docker Desktop from https://www.docker.com/products/docker-desktop and run this again."
command -v python3 >/dev/null || fail "Python 3 isn't installed."
if ! docker info >/dev/null 2>&1; then
  echo "Starting Docker Desktop..."; open -a Docker
  for _ in $(seq 1 60); do docker info >/dev/null 2>&1 && break; sleep 2; done
  docker info >/dev/null 2>&1 || fail "Docker didn't start. Open Docker Desktop, wait for it to say it's running, then run this again."
fi

say "Backend packages"
cd "$ROOT/backend" || exit 1
[ -d node_modules/nodemailer ] || npm install || fail "npm install failed in backend/."
[ -f .env ] || cp .env.example .env

say "Database"
npm run db:up || fail "Couldn't start the database. Is something else using port 5433?"
npm run migrate || fail "Database migrations failed."
node scripts/import-drinks.js || fail "Loading the iTap drink list failed."
node scripts/create-default-logins.js || fail "Creating the logins failed."

MANAGERS=$(node --input-type=module -e "
import 'dotenv/config'; import pg from 'pg';
const c = new pg.Client({ connectionString: process.env.DATABASE_URL }); await c.connect();
const r = await c.query(\"SELECT count(*)::int AS n FROM staff_users u JOIN staff_credentials s ON s.staff_user_id = u.id WHERE u.role = 'manager' AND u.is_active\");
console.log(r.rows[0].n); await c.end();" 2>/dev/null || echo 0)
if [ "$MANAGERS" = "0" ]; then
  say "Create the manager login (first time only)"
  read -r -p "Manager's email: " MEMAIL
  read -r -p "Manager's name: " MNAME
  node scripts/create-staff.js --email "$MEMAIL" --name "$MNAME" --role manager || fail "Couldn't create the manager login."
fi

say "Website"
cd "$ROOT/frontend" || exit 1
[ -d node_modules ] || npm install || fail "npm install failed in frontend/."
npm run build || fail "The website build failed."

# Everything started in the background is stopped when this window closes.
BG_PIDS=""
trap 'kill $BG_PIDS 2>/dev/null' EXIT

say "Trivia app"
cd "$ROOT/itap-trivia" || exit 1
if curl -s -o /dev/null http://localhost:5050/; then
  echo "Trivia is already running on port 5050."
else
  if [ ! -d .venv ]; then python3 -m venv .venv && ./.venv/bin/pip install -q -r requirements.txt || fail "Trivia setup failed."; fi
  ./.venv/bin/python app.py > /tmp/itap-trivia.log 2>&1 &
  BG_PIDS="$BG_PIDS $!"
fi

# Links for this Mac and for phones on the same Wi-Fi. MAC_NAME.local stays the
# same on any network; the number address changes when the Wi-Fi does.
MAC_NAME=$(scutil --get LocalHostName 2>/dev/null)
LAN_IP=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null)
# The site's Trivia buttons need an address phones can reach too (not "localhost").
if [ -n "$LAN_IP" ]; then TRIVIA_URL="http://$LAN_IP:5050"; else TRIVIA_URL="http://localhost:5050"; fi

# Secure https:// links through a free Cloudflare quick tunnel, when cloudflared is
# installed (brew install cloudflared). Phones with HTTPS-only Safari (Lockdown Mode)
# refuse plain http:// addresses; these links work on any phone, on any network.
# The addresses are new each time the site starts.
SITE_HTTPS=""; TRIVIA_HTTPS=""; PROXY_ENV=""
start_tunnel() { # start_tunnel <port> <log file>
  cloudflared tunnel --no-autoupdate --url "http://localhost:$1" > "$2" 2>&1 &
  BG_PIDS="$BG_PIDS $!"
}
tunnel_url() { # tunnel_url <log file>  -> prints the https address once it appears, or nothing
  for _ in $(seq 1 30); do
    url=$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' "$1" 2>/dev/null | head -1)
    [ -n "$url" ] && { echo "$url"; return; }
    sleep 1
  done
}
# install-secure-links.command puts cloudflared in tools/ when Homebrew isn't used.
[ -x "$ROOT/tools/cloudflared" ] && PATH="$ROOT/tools:$PATH"
if command -v cloudflared >/dev/null; then
  say "Secure links (Cloudflare)"
  start_tunnel 5050 /tmp/itap-tunnel-trivia.log
  start_tunnel 3000 /tmp/itap-tunnel-site.log
  TRIVIA_HTTPS=$(tunnel_url /tmp/itap-tunnel-trivia.log)
  SITE_HTTPS=$(tunnel_url /tmp/itap-tunnel-site.log)
  if [ -n "$TRIVIA_HTTPS" ]; then
    TRIVIA_URL="$TRIVIA_HTTPS"
    PROXY_ENV="TRUST_PROXY=1"   # visitors arrive through the tunnel
  else
    echo "Couldn't get a secure link (is this Mac online?). Using the Wi-Fi links instead."
  fi
fi

say "Starting the website  (Ctrl+C to stop)"
printf '\n  On this Mac:   \033[1;32mhttp://localhost:3000\033[0m\n'
if [ -n "$LAN_IP" ]; then
  [ -n "$MAC_NAME" ] && printf '  On your phone: \033[1;32mhttp://%s.local:3000\033[0m\n' "$MAC_NAME"
  printf '      or:        \033[1;32mhttp://%s:3000\033[0m   (if the first phone link does not load)\n' "$LAN_IP"
  printf '  The phone has to be on the same Wi-Fi as this Mac. If macOS asks to let node or Python\n  accept incoming connections, click Allow.\n\n'
else
  printf '  This Mac is not on Wi-Fi, so phones cannot reach it right now.\n\n'
fi
if [ -n "$SITE_HTTPS" ]; then
  printf '  \033[1mSecure link for any phone, on any network:\033[0m\n'
  printf '      Website:   \033[1;32m%s\033[0m\n' "$SITE_HTTPS"
  [ -n "$TRIVIA_HTTPS" ] && printf '      Trivia:    \033[1;32m%s\033[0m   (the Trivia page QR code uses this)\n' "$TRIVIA_HTTPS"
  printf '\n'
elif ! command -v cloudflared >/dev/null; then
  printf '  Phones with "HTTPS-Only" Safari (Lockdown Mode) cannot open these http:// links.\n'
  printf '  For secure links that work on every phone, double-click \033[1minstall-secure-links.command\033[0m once.\n\n'
fi
cd "$ROOT/backend" || exit 1
(sleep 3; open http://localhost:3000) &
env TRIVIA_URL="$TRIVIA_URL" $PROXY_ENV node src/site/site.server.js
