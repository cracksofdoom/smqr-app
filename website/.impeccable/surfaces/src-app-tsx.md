---
version: 1
slug: "src-app-tsx"
primary_target: "src/App.tsx"
related_targets: ["index.html"]
---

# Website (multi-page)

Scope: the public site in `website/`, a static multi-page Vite build with six pages: Home, How it works, Try it, Merchants, Protocol, Research. Mode: Persuade (Home), with Read on the inner pages.

Audience, in layers: customers and merchants (Home, How it works, Merchants), payment providers (Protocol), examiners (Research). Primary action: view the source on GitHub. Secondary: forge a code on Try it.

Constraints: the user pinned Apple's design language (the apple-design skill) on 2026-12-14, and asked for separate pages instead of one long scroll. Only measured claims; the absent results are listed in PRODUCT.md.

## Direction contract

THESIS: Calm Apple-style product pages, where the product (real screens and the real signed code) is the hero. Each page answers one question. This refuses the overscrolled single page and the dark-green poster of the previous version.

OWN-WORLD: A light #fbfbfd and white ground, ink #1d1d1f with secondary #6e6e73, and brand green #0b7a4b for links and actions. Black stages for the forge and the protocol. System font (SF on Apple, self-hosted Inter elsewhere) with size-specific tracking; JetBrains Mono only for data. Translucent navigation, large phone renders with thin bezels, variable-size rounded tiles (no row of equal cards), pill buttons, chevron text links. Springs: critically damped by default.

STORY: Home says what it is in one line and shows the shop check, then routes to the pages. Each inner page has one job and ends with a link to the next page.

FIRST VIEWPORT (Home): A translucent nav. A centred two-line headline at about 80px, a one-line subhead, the "View the source" pill and a "Try to forge a code" chevron link. Below it, a large phone showing the confirm screen, with the white signed-QR sticker overlapping its lower left, tilted.

FORM: Apple product-page hub with spoke pages. Pinned by the user. seed: none (unavailable)

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
