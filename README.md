# SMQR Pay

QR merchant payments that resist phishing. Every payment QR is signed with Ed25519 (SMQR profile E, inside a standard EMVCo merchant QR). The customer app checks the signature, shows the verified shop and checks location before the customer approves with their mobile money PIN. Money moves through MarzPay (MTN MoMo and Airtel Money) until direct operator credentials arrive.

Undergraduate thesis project, Makerere University, group CS22-3. Supervisor: Dr. Rose Nakibuule.

## Screenshots

Real screens from the iOS simulator, with sample data. Refresh them with `make screenshots` (boot a simulator and start Metro first).

| Is this the shop in front of you? | A real account, the wrong place | Receipt |
|---|---|---|
| <img src="docs/screenshots/confirm-verified.png" width="240" alt="Confirm screen for a verified shop"> | <img src="docs/screenshots/confirm-lookalike.png" width="240" alt="Confirm screen warning that the till is registered 4.3 km away"> | <img src="docs/screenshots/receipt-paid.png" width="240" alt="Receipt for a paid payment"> |

| Home | Pay with a code | My payments |
|---|---|---|
| <img src="docs/screenshots/home.png" width="240" alt="Customer home screen"> | <img src="docs/screenshots/pay-with-code.png" width="240" alt="Pay with merchant code and sale code"> | <img src="docs/screenshots/history.png" width="240" alt="Payment history"> |

| Merchant home | New sale | Register a shop |
|---|---|---|
| <img src="docs/screenshots/merchant-home.png" width="240" alt="Merchant home with balance and payments"> | <img src="docs/screenshots/sell.png" width="240" alt="New sale screen"> | <img src="docs/screenshots/register-shop.png" width="240" alt="Register a shop form"> |

| Sign in | Dark mode | Dark mode |
|---|---|---|
| <img src="docs/screenshots/sign-in.png" width="240" alt="Sign in with a mobile number"> | <img src="docs/screenshots/home-dark.png" width="240" alt="Customer home in dark mode"> | <img src="docs/screenshots/merchant-home-dark.png" width="240" alt="Merchant home in dark mode"> |

## What is in the repo

| Path | What it is |
|---|---|
| `packages/smqr` | Shared TypeScript library: build and verify SMQR codes, Z85, CRC, geohash, JWKS. Passes all 12 published test vectors and rebuilds vector E2 byte for byte. |
| `apps/api` | Node.js 22 + TypeScript API (Fastify, PostgreSQL, Redis, BullMQ). Signing, codes, payments, double-entry ledger, MarzPay adapter, webhooks, payouts, USSD, fraud reports. |
| `apps/mobile` | React Native CLI app (no Expo) for customers and merchants. |
| `website/` | Static multi-page website (React + TypeScript, Vite). Runs the real verifier in the browser. Also the admin portal at `/portal/`: payments, merchants, customers, and QR sticker design, issue and print. See `website/README.md`. |
| `deploy/` | nginx TLS front end (TLS 1.2 and 1.3 only). |
| `docs/` | Architecture, security, testing report, decisions and guesses, MarzPay setup. |

## Run it locally

Needs Node 22, PostgreSQL 15+ and Redis 7 (or Docker).

The `makefile` at the repo root wraps the steps below and the mobile builds. `make` lists every command; the usual loop on a Mac is `make setup` once, then `make dev` (API), `make start` (Metro) and `make android` or `make ios`. Check real SMS with `make api-sms to=0772123456`.

By hand:

```sh
npm ci
npm run build -w packages/smqr
cp apps/api/.env.example apps/api/.env
npm run keygen -w apps/api >> apps/api/.env      # fresh dev secrets, never commit
# edit DATABASE_URL / REDIS_URL in apps/api/.env
cd apps/api
npx tsx --env-file=.env src/db/migrate.ts
npx tsx --env-file=.env src/scripts/seed.ts      # admin, two demo merchants
npx tsx --env-file=.env src/scripts/seed-demo.ts # optional: more shops, stickers and 45 days of payments
npx tsx --env-file=.env src/server.ts            # PAYMENT_PROVIDER=fake runs a simulator
```

Sign-in codes print in the API log while `SMS_PROVIDER=console`. The admin portal (`make web-dev`, then http://localhost:5173/portal/) signs in with the seeded admin number 0700 000 001; it needs `CORS_ORIGINS=http://localhost:5173,http://localhost:4173` in `apps/api/.env`. For real SMS set `SMS_PROVIDER=egosms` with `SMS_USERNAME`, `SMS_PASSWORD` and `SMS_SENDER_ID` (see `apps/api/.env.example`).

With Docker: `POSTGRES_PASSWORD=... docker compose up --build` (put a certificate in `deploy/certs/`).

On a Mac, run `./scripts/setup-mac.sh` and follow `docs/MAC-SETUP.md`. Mobile app: `docs/MAC-SETUP.md` part 3 and `docs/MOBILE.md`.

## Tests

```sh
npm test            # 19 library tests + 47 API integration tests on real PostgreSQL and Redis
```

The API tests include the thesis attack scenarios T1 to T7 and T10 to T12. See `docs/TESTING.md`.

## Switching to MarzPay

Set `PAYMENT_PROVIDER=marzpay` and the three `MARZPAY_*` values. Steps in `docs/MARZPAY-SETUP.md`.

## Security rules for this repo

- No secret ever goes in git. `.env` is ignored, CI runs gitleaks.
- Production refuses to start with the fake provider, console SMS, or a signing key outside a KMS.
- Report a vulnerability privately to the project owner, not in an issue.
