---
version: 1
slug: "website-src-app-tsx"
primary_target: "website/src/App.tsx"
related_targets: []
---

# Website landing page

Scope: public landing site in `website/` (Vite, React, TypeScript, static build). Mode: Persuade.

Audience, in layers: everyday customers and merchants (plain story first), payment providers and regulators (protocol and controls), examiners and researchers (measured results, team). Primary action: view the source on GitHub. Secondary: try forging a signed code in the page.

Proof on hand: real app screenshots (`website/public/screenshots`), the real signed test vector E2 verified in the browser by the project's own verifier, the thesis's measured results. No unmeasured claims (no SUS, T8/T9, low-end Android timing, users, partners).

## Direction contract

THESIS: The code itself is the proof. The page is built out of a real signed SMQR payload and lets the visitor attack it. It refuses the fintech landing template: no headline beside a phone mockup above a row of feature cards.

OWN-WORLD: A deep payment-green field (#0A3B28 family, brand #0B7A4B and #3CCB84 as its light accents) carries the hero and the verifier. The rest of the page is white with green-black ink. The payload is set in mono as working data, with tag segments colour-coded: 80 template in mint, 81 signature in amber. The QR code is a printed white sticker with a slight paper shadow. Rejections use a printed-stamp red. Display and body face: Schibsted Grotesk. Data face: JetBrains Mono.

STORY: A sticker costs nothing to print, so QR payments get swapped. SMQR codes are signed by the payment provider, and the wallet checks the shop before money moves. You can try to break a code yourself here. It works for USSD merchants too. It was measured, not just claimed. The code is open.

FIRST VIEWPORT: Green field, full bleed. Top left: the large headline in two lines with one sentence of subcopy, then the primary "View the source" button and "Try to forge a code". Right third: the white QR sticker for Kato General Store (UGX 15,000). Across the full width at the bottom: the 306-character payload as a mono ribbon, with segments for tags 80 and 81 lit and labelled.

FORM: Code as material, with a live forge bench (own ordered list, position 1). seed:c1bef2351521b71f

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
