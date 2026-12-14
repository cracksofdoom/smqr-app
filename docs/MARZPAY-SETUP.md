# MarzPay setup

Docs read: https://wallet.wearemarz.com/documentation/ (Dec 2026). New accounts start in sandbox until business verification clears. The base URL is the same for sandbox and live.

1. Create a MarzPay business account. Copy the API key and API secret from the dashboard.
2. Optional but recommended: Dashboard > Settings > Webhooks: add `https://YOUR_API_HOST/v1/webhooks/marzpay`, select `collection.*` and `disbursement.*`, turn on signing, copy the signing secret into `MARZPAY_WEBHOOK_SECRET`.
   Without the secret the API still runs. Webhooks are then treated as hints, and a payment is credited only after the API reads it back from MarzPay with your key and the reference and amount match. A poller also checks open payments every 30 seconds, so payments complete even with no public webhook URL (handy on a laptop).
3. For payouts (send-money): add the API server's public IP to MarzPay's API whitelist and activate the marketplace subscription. Collections work without this.
4. In `apps/api/.env`:
   ```
   PAYMENT_PROVIDER=marzpay
   MARZPAY_API_KEY=...
   MARZPAY_API_SECRET=...
   MARZPAY_WEBHOOK_SECRET=...   # optional
   PUBLIC_BASE_URL=https://YOUR_API_HOST
   ```
5. Run the API and the worker (`npm run start:worker -w apps/api`). With `marzpay` the worker must run as its own process.
6. Make a UGX 500 payment to yourself and check `webhook_events`, `payments` and `postings`.

The API needs a public HTTPS URL for webhooks. For local tests, use a tunnel such as cloudflared.

Things to confirm in the sandbox (see DECISIONS.md): GET response shape, timestamp unit, disbursement reference field, test phone numbers.
