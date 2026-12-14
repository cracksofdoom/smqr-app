# Run SMQR Pay on a Mac

Tested commands for macOS on Apple Silicon. Paths are relative to the `smqr-app` folder.

## 1. Backend (API, PostgreSQL, Redis)

You need Homebrew (https://brew.sh) and Node 22 or newer (`nvm install 22 && nvm use 22`).

```sh
cd ~/code/smqr-app
./scripts/setup-mac.sh
```

The script installs PostgreSQL 16 and Redis, creates the `smqr` and `smqr_test` databases, runs `npm ci`, writes `apps/api/.env` with fresh secrets, runs the migrations and adds demo data. Run it again any time: it skips what is done.

Start the API and leave the terminal open:

```sh
cd apps/api
npx tsx watch --env-file=.env src/server.ts
```

Check it in another terminal: `curl http://localhost:8080/readyz` should print `{"ok":true}`.

Demo logins (the sign-in code prints in the API terminal, because SMS goes to the console in dev):
- Merchant "Kato General Store": 0772000123
- Look-alike merchant "Kato Genaral Store": 0752000999
- Admin: 0700000001
- Any other Uganda number signs in as a new customer.

Run the tests (the script prints the exact line with your password):

```sh
TEST_DATABASE_URL=postgres://smqr:YOUR_DB_PASSWORD@localhost:5432/smqr_test npm test
```

## 2. Use MarzPay instead of the simulator

Edit `apps/api/.env`:

```
PAYMENT_PROVIDER=marzpay
MARZPAY_API_KEY=your key
MARZPAY_API_SECRET=your secret
MARZPAY_WEBHOOK_SECRET=            # optional, leave empty if you have none
```

With `marzpay`, also run the worker in a second terminal:

```sh
cd apps/api && npx tsx watch --env-file=.env src/worker.ts
```

Your laptop has no public URL, so MarzPay cannot send webhooks to it. That is fine: the worker asks MarzPay for the status of each open payment every 30 seconds and credits it once MarzPay says completed. To receive webhooks too, run a tunnel such as `cloudflared tunnel --url http://localhost:8080` and set `PUBLIC_BASE_URL` to the tunnel URL.

## 3. Mobile app (React Native CLI)

One-time tools:
- Xcode from the App Store, then `xcode-select --install`
- CocoaPods: `brew install cocoapods`
- Watchman: `brew install watchman`
- Android: Android Studio, an emulator (API 35), and JDK 17: `brew install --cask zulu@17`. Add to `~/.zshrc`:
  ```sh
  export JAVA_HOME=/Library/Java/JavaVirtualMachines/zulu-17.jdk/Contents/Home
  export ANDROID_HOME=$HOME/Library/Android/sdk
  export PATH=$PATH:$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools
  ```

Install and run:

```sh
cd apps/mobile
npm ci
npm start                    # Metro, keep it open

# second terminal, iOS simulator:
cd apps/mobile/ios && pod install && cd ..
npm run ios

# or Android emulator:
npm run android
```

The debug app talks to `http://localhost:8080` on the iOS simulator and `http://10.0.2.2:8080` on the Android emulator. On a real phone, set your Mac's Wi-Fi IP in `apps/mobile/src/config.ts` (`DEV_API`).

The camera does not work in the iOS simulator. To try scanning, use an Android emulator with a virtual scene, or a real phone. On a real phone, sign in as the merchant on one device, open Sell, and scan from the other.

Push notifications need Firebase files (see `docs/MOBILE.md`). Without them the app works and merchants still get SMS alerts (printed in the API terminal in dev).

## Common problems

| Problem | Fix |
|---|---|
| `role "smqr" does not exist` | Run `./scripts/setup-mac.sh` again |
| Port 5432 in use by another Postgres (Postgres.app, Docker) | Stop it, or change the port in `DATABASE_URL` |
| `Unable to resolve module @smqr/core` in Metro | From the repo root: `npm run build -w packages/smqr`, then restart Metro with `npm start -- --reset-cache` |
| iOS build fails after `pod install` | `cd ios && pod deintegrate && pod install` |
| Android: `SDK location not found` | Set `ANDROID_HOME` as above, or create `android/local.properties` with `sdk.dir=/Users/YOU/Library/Android/sdk` |
