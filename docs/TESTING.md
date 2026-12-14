# Test report

Run: `npm test` (needs PostgreSQL and Redis, see README). CI runs the same.

Result on 13 Dec 2026: library 19/19 pass, API 47/47 pass.

## Thesis attack scenarios

| Test | Automated test | Result |
|---|---|---|
| T1 plain EMVCo sticker | `attacks.test.ts` T1 | Pass: REJECT_UNSIGNED, no collection started |
| T2 fake template 81 | T2 | Pass: REJECT_SIGNATURE |
| T3 another merchant's valid code | T3 | Pass: other merchant's name, area and photo shown, distance > 150 m, only that merchant alerted, flagged by "paid but got nothing" |
| T4 edited amount and merchant, CRC recomputed | T4 | Pass: REJECT_SIGNATURE |
| T5 replay of a paid code | T5, T5b (expired) | Pass: REJECT_REPLAY, REJECT_EXPIRED |
| T6 same code from two phones at once | T6 (4 concurrent requests) | Pass: exactly one payment, one MarzPay call |
| T7 code containing a URL | T7 | Pass: REJECT_FORMAT, nothing opened |
| T8 TLS interception with self-signed cert | Manual, release build on a phone | To run: mitmproxy with its CA installed on the phone. Expected: requests fail |
| T9 SSLv3, TLS 1.0, TLS 1.1 | Manual against nginx | To run: `openssl s_client -connect HOST:443 -tls1_1` (and `-tls1`). Expected: handshake failure. Or SSL Labs |
| T10 retry with same idempotency key | T10 | Pass: same payment id, one MarzPay call |
| T11 forged webhook | T11 (wrong secret, stale timestamp, no signature, edited body) | Pass: 401, no ledger change. A valid webhook while MarzPay still says "processing" posts nothing |
| T12 duplicate webhook delivery | T12 (3 deliveries) | Pass: first accepted, rest duplicate, one journal entry |

## Without a webhook secret (`no-webhook-secret.test.ts`)

- Unsigned "completed" callback while MarzPay says processing: nothing posted. Redelivery after completion settles it.
- Forged callback naming the attacker's own completed transaction: ignored, no money moved.
- Callback for an unknown transaction: ignored.
- No webhook at all: the poller completes the payment.

## Other automated checks

- All 12 SMQR conformance vectors, Z85 RFC 32 example, CRC check value 29B1.
- Amount validation: -15000, 0, 1.5, "15000", 499, 10^12 all refused. No deposit endpoint.
- Static code cap, revocation of old stickers, payer cannot change a dynamic amount, shop confirmation required.
- MarzPay reports a different amount: payment failed, nothing posted.
- Wrong-shop report moves funds to hold. Other users cannot see or report a payment.
- New merchant 24 h hold, payout refused above available, payout settles via webhook, ledger balances.
- Ledger rows cannot be updated or deleted.
- Forged and `alg: none` JWTs refused, OTP lockout, refresh-token reuse revokes the session.
- USSD: gateway secret, merchant sale code, customer sees name and area, single use, app can pay U1 codes, guessing throttled.

## Bug found by the tests

Refresh-token reuse detection rolled back its own revocation (the error was thrown inside the transaction). Fixed in `security/tokens.ts`.

## Not yet tested

- Real MarzPay sandbox (waiting for credentials). The adapter is tested against an in-memory MarzPay double that follows the documented API.
- The mobile app on a device. TypeScript compiles and the Android release JS bundle builds. Native builds need Android Studio or Xcode.
- Usability study (SUS), phone timing.
