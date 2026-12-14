# Architecture

## Components

```
 Customer app (RN) ──HTTPS, pinned──┐                ┌── MarzPay API (collect-money, send-money)
 Merchant app (RN) ─────────────────┤                │        │ signed webhooks
 USSD gateway (Africa's Talking) ───┼──> nginx ──> API (Fastify) <┘
                                    │     TLS1.2+    │   │
                                    │                │   └── Redis: rate limits, OTPs, BullMQ queue
                                    │                └────── PostgreSQL: users, merchants, tills, codes,
                                    │                         payments, ledger, webhooks, reports, audit
                                    └── Worker (BullMQ): webhook processing, alerts (SMS, FCM), payouts, reconcile
```

## Payment flow (per-sale code)

1. Cashier types the amount. `POST /v1/tills/:id/codes/dynamic` signs an SMQR profile E code: merchant code, amount, reference, 120 s expiry, 16-byte nonce, till geohash. The row goes into `payment_codes`.
2. Customer scans. The app verifies offline with the cached JWKS (`/.well-known/smqr-keys.json`). A failed check stops there with a reason and no way to continue.
3. App calls `POST /v1/codes/resolve`. The API verifies again, finds the nonce, checks the signed fields match what was issued, and returns the verified profile: KYC name, agent photo, area, months active, warnings.
4. App compares phone GPS with the till geohash on the device and shows "Is this the shop in front of you?".
5. `POST /v1/payments` with an `Idempotency-Key`. One SQL statement consumes the nonce (`UPDATE ... WHERE state='issued' AND expires_at > now()`), so a code pays once even under races.
6. API calls MarzPay `collect-money` with the payment id as the reference (UUID v4, also MarzPay's idempotency key). The customer approves on their phone with their PIN.
7. MarzPay sends a signed webhook. The API checks the HMAC and timestamp, stores the event once (`webhook_events` unique key), and queues it.
8. The worker re-reads the transaction from MarzPay, checks the amount, marks the payment succeeded and posts the ledger in one transaction.
9. Merchant gets SMS and push at once. The customer receipt says "show this to the cashier" and has a "Wrong shop" button for 30 minutes.

## Static stickers and USSD merchants

- Static code: no amount, 365-day expiry, lower cap (UGX 200,000), stronger warnings. A new static code revokes the old one.
- Sticker management: a merchant designs and issues stickers for their own till in the app (QR stickers screen); an admin can issue, restyle, print and withdraw stickers for any till in the web portal. The look (template, colour, headline, till number, print size) is stored as `payment_codes.design` and is never part of the signed payload, so restyling cannot change who gets paid. The line telling customers to check the shop name is always printed. Issuing, restyling and withdrawing are audited (`code.issue_static`, `code.update`, `code.revoke`) with `issued_by` / `revoked_by`.
- USSD merchant (U1): dials the menu, types the amount, gets a 6-digit code by SMS (5 min, single use). The customer pays with merchant code and that code, in the app or on USSD, and sees the registered name and area first.

## Ledger

Double entry, integer UGX, positive = debit. A deferred trigger rejects unbalanced entries. Postings and entries are append-only.

| Event | Debit | Credit |
|---|---|---|
| Collection confirmed | provider_clearing | merchant_payable (net), platform_fees |
| Wrong-shop report | merchant_payable | dispute_hold |
| Payout requested | merchant_payable | payout_clearing |
| Payout confirmed | payout_clearing | provider_clearing |
| Payout failed | payout_clearing | merchant_payable |

New merchants (first 30 days) cannot withdraw a payment until 24 hours after it settles.

## Provider abstraction

`apps/api/src/providers/types.ts` defines `PaymentProvider`: collect, getCollection, disburse, getDisbursement, verifyWebhook, parseWebhook. Adapters: `marzpay.ts` (working), `fake.ts` (dev only), and stubs for MTN MoMo Open API and Airtel Money. Adding an operator means one new file and one line in `container.ts`.

## Admin portal

`website/portal/` is a single-page admin console served beside the public site. Admins sign in with the same phone code as the app; any other role is signed out at once. The access token stays in memory and the refresh token in `sessionStorage`, so closing the tab ends the session. The API allows the portal's origin through `CORS_ORIGINS` (https only in production).

| Endpoint | What it returns |
|---|---|
| `GET /v1/admin/overview` | Today and 7-day settled totals, a 14-day series, counts that need attention, latest payments |
| `GET /v1/admin/payments` (`status`, `merchantId`, `payerUserId`, `q`, `from`, `to`, `before`, `limit`) | `{ rows, totals }`; keyset paging on `before` |
| `GET /v1/admin/payments/:id` | One payment with its fraud reports |
| `GET /v1/admin/merchants` (`status`, `q`), `GET /v1/admin/merchants/:id` | Shops with money received and sticker state; detail with tills, balance and series |
| `GET /v1/admin/customers` (`q`), `GET /v1/admin/customers/:id` | People who have paid, with totals |
| `GET /v1/admin/codes`, `POST /v1/admin/tills/:tillId/codes/static`, `PATCH /v1/admin/codes/:id`, `POST /v1/admin/codes/:id/revoke` | Sticker and sale-code management |

The merchant app uses `GET /v1/merchants/me/codes`, `PATCH /v1/merchants/me/codes/:id`, `POST /v1/merchants/me/codes/:id/revoke`, `GET /v1/merchants/me/payments` (`status`, `before`) and `GET /v1/merchants/me/payments/summary`. Merchants see payer numbers masked.

## Operator apps

The code is a standard EMVCo merchant QR. MTN and Airtel scanners read the fields they know and skip templates 80 and 81. Full protection inside their apps needs them to call a verifier (the `@smqr/core` library or `/v1/codes/resolve`). Until then only this app runs all five checks.
