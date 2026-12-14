# Product

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

The product is two surfaces: a React Native CLI mobile app (iOS and Android, `apps/mobile`) and a public website (`website/`, web). The app follows each OS's conventions through @xaui/native; the website is plain web.

## Stack

- Mobile: React Native 0.89 CLI (no Expo), @xaui/native components, Reanimated 4.
- API: Node.js 22, TypeScript, Fastify, PostgreSQL, Redis, BullMQ.
- Website: React + TypeScript (Vite), static build. Hosting not decided yet, so the build must work on any static host (confirmed by the user).

## Users

- **Customers** in Uganda who pay small shops with mobile money (MTN MoMo, Airtel Money) by scanning a merchant QR code, often at a busy counter, under time pressure.
- **Merchants**: small traders, some with a smartphone, many with only a basic phone and USSD.
- **Payment providers and regulators**: MTN, Airtel, banks, the national switch, Bank of Uganda, MarzPay. They would have to adopt signature verification for it to protect everyone.
- **Examiners and researchers**: the project is a Makerere University final-year thesis (group CS22-3, supervisor Dr. Rose Nakibuule).

The website speaks to all three outside audiences in layers: a plain-language story first, then the protocol and results for technical readers, then the team (confirmed by the user).

## Product Purpose

Stop QR payment phishing ("quishing"): a fraudster covering a shop's QR sticker with their own, so customers pay the wrong account. SMQR Pay makes every merchant QR code prove who issued it and which shop it belongs to, before any money moves. Success means a customer cannot be silently redirected to a stranger's account.

## Positioning

SMQR (Signed Merchant QR) keeps the EMVCo merchant-presented QR format banks already read and adds two data objects (tags 80 and 81): a security template (key id, expiry, nonce, the till's location) and an Ed25519 signature made by the payment provider, not the merchant. Because a fraudster can still register a real merchant account, SMQR also binds each payment to a verified identity: registered name and an agent-taken shop photo, a location check against the till, short-lived dynamic codes, real-time merchant alerts, and payout holds. Signing alone, or inspection alone, is what others offer; SMQR combines a compatible signature with identity binding, and works for USSD-only merchants.

## Operating Context

- Customer flow: scan, offline signature check, "Is this the shop in front of you?" screen (name, photo, area, location result), approve on the mobile money PIN prompt, receipt to show the cashier, "Wrong shop" report for 30 minutes.
- Merchant flow: per-sale dynamic QR on their own screen (120 s, single use), instant SMS/push alert per payment, balance and payouts, "customer paid but I got nothing" report.
- USSD merchants receive a 6-digit sale code by SMS (EgoSMS); customers pay with merchant code plus that code.
- Money moves through the MarzPay API (MTN and Airtel collections) while direct operator credentials are pending.

## Capabilities and Constraints

- Implemented: API, shared verifier library (`packages/smqr`), mobile app, SMS via EgoSMS, MarzPay integration, USSD flow.
- No public app store listing or download exists yet. The website's primary action is the source code: https://github.com/cracksofdoom/smqr-app (confirmed by the user).
- Not a licensed product: no Bank of Uganda licence; a research prototype on the path to deployment.
- Wallets that do not verify signatures gain no protection; real impact needs MTN, Airtel or the national switch to adopt verification.

## Brand Commitments

- Name: **SMQR Pay** (app); **SMQR** (the protocol).
- Brand green as used in the app theme (`apps/mobile/src/theme.ts`): light `#0B7A4B`, dark `#3CCB84`. App mark: a QR glyph on a green rounded square.
- Voice: plain, direct, safety-first, short sentences; never asks users to share a PIN or code.

## Evidence on Hand

From the thesis (`QR-thesis-CS22-3.pdf`) and the repo, measured and reportable:
- Offline verification: 0.11 ms per code (Node.js 22) and 0.28 ms (Python 3.13) on one 2.3 GHz Xeon core; about 9,000 codes per second per core.
- 12 published test vectors; two independent verifiers (Python and TypeScript) agree on all of them.
- Attack tests: 10 of 12 automated and passing (forged, unsigned, tampered, replayed, concurrent replay, URL-in-code, idempotent retry, forged and duplicate webhooks, look-alike merchant). T8 (certificate pinning) and T9 (old TLS) need a device and deployed server and are not yet run.
- Code size: 282 characters static, 306 dynamic; QR version 12 at level M, legible at about 3 cm.
- A security audit of the team's own 2022 prototype: ten findings with fixes.
- Eight adversary types in the threat model.
- Real app screenshots: `docs/screenshots/` (README) and `website/public/screenshots/` (website), captured from the iOS simulator with `apps/mobile/scripts/capture-screenshots.mjs`. Screen data is sample data.
- A real signed code: test vector E2 in `packages/smqr/test/test-vectors.json` (Kato General Store, UGX 15,000).

Absent and not to be fabricated: usability study results (SUS score, participants), T8/T9 results, low-end Android timing, users, merchants, partners, testimonials, press, pricing, launch dates.

## Product Principles

1. Verify before money moves: the check happens on the phone, at scan time, before the PIN prompt.
2. Show the person, not just the code: identity and place are what a customer can actually judge.
3. Fit what exists: EMVCo-compatible codes, mobile money rails, USSD merchants included.
4. Make fraud loud: if something slips through, the merchant and the system notice at the first sale.
5. Claim only what was measured.

## Accessibility & Inclusion

- Many users read English as a second language: plain words, short sentences.
- Meaning never carried by colour alone (warnings are written out).
- Website: WCAG 2.2 AA contrast, keyboard navigable, works on low-end Android browsers and slow connections (light pages, compressed images).
