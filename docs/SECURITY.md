# Security controls

| Area | Control | Where |
|---|---|---|
| Code integrity | Ed25519 over "SMQR-E1\0" + payload, Z85 signature in template 81. Verified offline in the app and again online. | `packages/smqr`, `modules/codes.ts` |
| Code to record binding | Signed merchant code, kind, amount and reference must equal the row stored at issue. | `resolvePayload` |
| Replay | 16-byte nonce, single atomic state change, 120 s expiry for per-sale codes. | `initiatePayment` |
| Fake merchant | Name from KYC, photo by field agent, area, age, "new merchant" label, location check on device, merchant alerts, wrong-shop hold, "paid but got nothing" flagging, 24 h settlement hold for new merchants. | `codes.ts`, `payments.ts`, `payouts.ts` |
| Amounts | Integers only, 500 to 5,000,000 UGX, static cap 200,000. DB `CHECK (amount > 0)`. No deposit endpoint. | `validation.ts`, migration |
| Signing keys | Dev: seed in env. Production must use a KMS/HSM (startup refuses otherwise). Public keys as JWKS. Rotation via `SMQR_EXTRA_PUBLIC_KEYS`. | `security/signer.ts` |
| Auth | Phone + SMS OTP (HMAC with pepper in Redis, 5 min, 5 tries, 3 sends per 15 min). Access JWT HS256 15 min. Refresh tokens 30 days, stored hashed, rotated, reuse revokes the family. | `security/` |
| Authorization | Role checks per route. Owners only see their tills, payments and balances. | `app.ts` |
| Webhooks | HMAC-SHA256 over "timestamp.rawBody", constant-time compare, 5 min window, dedupe, status re-read from MarzPay before any balance change. Secret is optional: without it a callback is only a hint, and settlement requires the MarzPay API to return a completed transaction whose reference is this payment and whose amount matches. | `providers/marzpay.ts`, `modules/webhooks.ts` |
| Idempotency | `Idempotency-Key` on payments and payouts, unique in DB. MarzPay reference = payment UUID. | `payments.ts`, `payouts.ts` |
| Transport | TLS 1.2/1.3 only at nginx, HSTS. App pins two public keys in release builds and refuses to start without them. | `deploy/nginx`, `apps/mobile/src/security/pinning.ts` |
| Input | zod schemas, `.strict()` bodies, 16 KB body limit, parameterised SQL only. | `app.ts` |
| Abuse | Redis-backed rate limits per user or IP, tighter on auth, pay and OTP lookup. Per-merchant lockout on USSD code guessing. | `app.ts`, `codes.ts` |
| Secrets | Env only, zod-validated, `.env` ignored, gitleaks in CI, logs redact tokens and signatures. | `config.ts`, `container.ts` |
| Mobile storage | Refresh token and key set in Keychain/Keystore, this device only. App never asks for the mobile money PIN. | `apps/mobile/src/security/storage.ts` |
| Containers | Non-root user, read-only filesystem, no-new-privileges. | `Dockerfile`, `docker-compose.yml` |
| Audit | Append-only `audit_log` for payments, reports, KYC and payouts. | migration |

## Lessons from the old qpey backend

| Old bug | Fix here |
|---|---|
| Mongo URI, MoMo keys and JWT key committed | Env only, gitleaks, startup refuses weak setups |
| Negative amounts accepted | zod positive integers plus DB CHECK |
| `/deposit` minted money | No such endpoint. Balances come only from confirmed provider events through the ledger |
| Non-atomic balance updates | Postgres transactions, row locks, balanced-entry trigger |
| QR was encrypted, not signed, merchant ID outside | Ed25519 signature over every field |
| Hardcoded QR "123456", scanner never called server | Fresh signed code per sale, online verification on every scan |

## Still to do before real money

- Wire a KMS signer (AWS KMS or Google Cloud KMS Ed25519) and remove the env signer.
- Pen test, and threat-model review with the supervisor.
- Bank of Uganda licensing question (payment service provider or licensed partner).
- Data protection: register with the PDPO under the Data Protection and Privacy Act 2019.
