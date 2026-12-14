#!/usr/bin/env bash
# One-time local setup on macOS (Apple Silicon or Intel).
# Installs PostgreSQL 16 and Redis with Homebrew, creates databases, installs packages,
# writes apps/api/.env with fresh dev secrets, runs migrations and seeds demo data.
# Safe to run again: it skips steps that are already done.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT=$(pwd)
say() { printf "\n\033[1m==> %s\033[0m\n" "$*"; }

command -v brew >/dev/null || { echo "Install Homebrew first: https://brew.sh"; exit 1; }

NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
if [ "$NODE_MAJOR" -lt 22 ]; then
  echo "Node 22 or newer is needed (you have: $(node -v 2>/dev/null || echo none))."
  echo "With nvm: nvm install 22 && nvm use 22    or: brew install node@22"
  exit 1
fi

say "PostgreSQL 16 and Redis"
brew list postgresql@16 >/dev/null 2>&1 || brew install postgresql@16
brew list redis >/dev/null 2>&1 || brew install redis
brew services start postgresql@16 >/dev/null || true
brew services start redis >/dev/null || true
PG_BIN="$(brew --prefix postgresql@16)/bin"
for i in {1..20}; do "$PG_BIN/pg_isready" -q -h localhost && break; sleep 1; done
"$PG_BIN/pg_isready" -h localhost || { echo "PostgreSQL did not start. Try: brew services restart postgresql@16"; exit 1; }
redis-cli ping >/dev/null || { echo "Redis did not start. Try: brew services restart redis"; exit 1; }

say "Database user and databases"
ENV_FILE="$ROOT/apps/api/.env"
if [ -f "$ENV_FILE" ] && grep -q '^DATABASE_URL=postgres://smqr:' "$ENV_FILE"; then
  DB_PASS=$(sed -n 's#^DATABASE_URL=postgres://smqr:\([^@]*\)@.*#\1#p' "$ENV_FILE")
else
  DB_PASS=$(openssl rand -hex 16)
fi
PSQL="$PG_BIN/psql -h localhost -d postgres -v ON_ERROR_STOP=1 -q"
if $PSQL -tAc "SELECT 1 FROM pg_roles WHERE rolname='smqr'" | grep -q 1; then
  $PSQL -c "ALTER ROLE smqr WITH LOGIN PASSWORD '$DB_PASS'"
else
  $PSQL -c "CREATE ROLE smqr WITH LOGIN CREATEDB PASSWORD '$DB_PASS'"
fi
for db in smqr smqr_test; do
  $PSQL -tAc "SELECT 1 FROM pg_database WHERE datname='$db'" | grep -q 1 || $PSQL -c "CREATE DATABASE $db OWNER smqr"
done

say "Installing packages"
npm ci
npm run build -w packages/smqr

if [ ! -f "$ENV_FILE" ]; then
  say "Writing apps/api/.env (git-ignored)"
  {
    echo "NODE_ENV=development"
    echo "PORT=8080"
    echo "PUBLIC_BASE_URL=http://localhost:8080"
    echo "DATABASE_URL=postgres://smqr:$DB_PASS@localhost:5432/smqr"
    echo "REDIS_URL=redis://localhost:6379/0"
    echo "PAYMENT_PROVIDER=fake"
    echo "SMS_PROVIDER=console"
    echo "# For MarzPay: set PAYMENT_PROVIDER=marzpay and fill these. The webhook secret is optional."
    echo "MARZPAY_API_KEY="
    echo "MARZPAY_API_SECRET="
    echo "MARZPAY_WEBHOOK_SECRET="
    (cd apps/api && npx tsx src/scripts/keygen.ts 2>/dev/null)
  } > "$ENV_FILE"
  chmod 600 "$ENV_FILE"
fi

say "Migrations and demo data"
(cd apps/api && npx tsx --env-file=.env src/db/migrate.ts && npx tsx --env-file=.env src/scripts/seed.ts)

cat <<MSG

Done. Next:

  Start the API (keep this terminal open):
    cd apps/api && npx tsx watch --env-file=.env src/server.ts

  Check it:   curl http://localhost:8080/readyz

  Run the tests:
    TEST_DATABASE_URL=postgres://smqr:$DB_PASS@localhost:5432/smqr_test npm test

  Mobile app: see docs/MAC-SETUP.md, part 3.
MSG
