# Mobile app (React Native CLI)

## Prerequisites

Node 22, JDK 17, Android Studio (SDK 35+) for Android, Xcode 16+ and CocoaPods for iOS. Follow https://reactnative.dev/docs/set-up-your-environment.

## First run

```sh
npm run build -w packages/smqr        # from the repo root, once
cd apps/mobile
npm ci
npm start                             # Metro
npm run android                       # or: cd ios && pod install && cd .. && npm run ios
```

The debug build talks to `http://10.0.2.2:8080` (the host machine from the Android emulator). Change `API_BASE_URL` in `src/config.ts` for a real phone.

## Before a release build

1. Set the production `API_BASE_URL` and `API_HOST` in `src/config.ts`.
2. Fill `PINNED_KEYS` with the current and a backup SPKI hash. The release app refuses to start without two pins.
3. Firebase: create a project, add `android/app/google-services.json` and `ios/SmqrPay/GoogleService-Info.plist` (both git-ignored), then add the Google Services Gradle plugin as described at https://rnfirebase.io. Without Firebase, push is off and SMS alerts still work.
4. Create a release keystore and sign the app. Keep the keystore out of git.

## Screens

Sign in (SMS code), Home, Scan to pay, Pay with merchant code (USSD merchants), Confirm shop (photo, KYC name, area, location result, Yes or No), Receipt (show to cashier, Wrong shop), Payment history, Register my shop, Merchant dashboard (balance, payments, "customer paid but I got nothing", payouts), Sell (per-sale QR with countdown).
