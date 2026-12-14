# Decisions and guesses

Lines marked GUESS need checking with Ian, MarzPay, MTN, Airtel, Bank of Uganda or field data.

| Item | Value | Status |
|---|---|---|
| Provider | MarzPay first, operator stubs for MTN MoMo and Airtel | Decided by Ian |
| Mobile framework | React Native CLI, no Expo | Decided by Ian |
| Push | Firebase Cloud Messaging | Follows from no Expo |
| GUI in codes | `ug.qpay` | GUESS, placeholder from spec |
| Per-sale code expiry | 120 s | GUESS |
| USSD sale code | 6 digits, 5 min, single use | GUESS |
| Location radius | 150 m | GUESS, test in Kampala markets |
| Static code cap | UGX 200,000 | GUESS |
| Min and max payment | UGX 500 to 5,000,000 | 500 is MarzPay's UG floor. Max is a GUESS (MarzPay allows 10,000,000) |
| New merchant window and hold | 30 days, 24 h | GUESS |
| Wrong-shop window | 30 minutes | GUESS |
| Platform fee | 0 basis points | GUESS, set FEE_BPS |
| Phone prefixes to network | MTN 76-79, Airtel 70, 74, 75 | GUESS, check UCC numbering plan |
| MarzPay GET response shape | Same as collect-money response | GUESS, docs show no schema |
| MarzPay webhook timestamp unit | Seconds or milliseconds accepted | GUESS, docs silent |
| Disbursement webhook reference field | `transaction.provider_reference`, falls back to `reference` | From MarzPay docs, odd naming, check in sandbox |
| Payer location sent to server | Only match/mismatch, plus a ~5 km cell for fraud reports | Privacy trade-off, review with supervisor |
| SMS gateway | EgoSMS (JSON API, `SMS_PROVIDER=egosms`) | Africa's Talking kept as an alternative |
| USSD gateway | Africa's Talking USSD format | GUESS |
| KMS | Not chosen | Needed before production |
| Webhook signing secret | Optional | Decided by Ian. API confirmation always required, poller every 30 s |
