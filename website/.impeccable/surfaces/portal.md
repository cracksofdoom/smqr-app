---
version: 1
slug: "portal"
primary_target: "src/portal/App.tsx"
related_targets: ["portal/index.html", "src/portal/portal.css"]
---

# Admin portal

Scope: the staff console at `/portal/`: overview, payments, merchants, customers, QR codes and the sticker designer. Mode: Operate.

Audience: SMQR operations staff (KYC and support), at a desk, in daylight, often answering a merchant or customer on the phone. Success: find a payment, shop or customer in seconds, and issue or withdraw a sticker without doubt about which till it affects.

Constraints: the user pinned Apple's design language (apple-design) and the same skills as the public site, on 2026-12-14. Sign-in is the app's phone code, limited to the admin role. Sticker designs are cosmetic only; the safety line is always printed.

## Direction contract

THESIS: A calm Mac-style console. Familiar affordances (sidebar, large titles, segmented filters, hairline tables, sheets) so the tool disappears into the task.

OWN-WORLD: The site's tokens (ink #1d1d1f, secondary #6e6e73, brand green #0b7a4b) on a #f5f5f7 ground with white panels. One family (system / Inter), tabular numerals for money, JetBrains Mono only for IDs and phone numbers in detail sheets.

FORM: Sidebar + views + right-edge sheets; the designer is controls beside a true-to-print preview on a grey desk.

FINISH: verified at 1440px and 390px against a seeded API (no overflow, no console errors), detector clean.
