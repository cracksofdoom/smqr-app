# SMQR Pay website: design

Scope: the multi-page site in `website/`. The mobile app's look lives in `apps/mobile/src/theme.ts` and is not covered here.

## Idea

The site uses Apple's product-page language, which the project owner chose. The real screens and the real signed code are the product shots. Each page answers one question and ends with a link to the next page, instead of one long scroll. Home is a hub of tiles, one per page.

## Colour

The ground is light, and the product imagery carries the colour. Black stages give the two technical pages (Try, Protocol) their weight.

| Token | Value | Use |
|---|---|---|
| `--bg` | `#fbfbfd` | Page ground |
| `--surface` / `--soft` | `#ffffff` / `#f5f5f7` | Tiles and cards / alternate bands, footer |
| `--ink` / `--ink-2` | `#1d1d1f` / `#6e6e73` | Text, primary and secondary |
| `--line` | `#d2d2d7` | Hairlines |
| `--brand` | `#0b7a4b` | The one accent: links, primary button, step numbers, pass marks |
| `--stage` / `--stage-2` / `--stage-3` | `#000` / `#161617` / `#2a2a2d` | Black stages and their panels |
| `--on-stage` / `--on-stage-2` | `#f5f5f7` / `#a1a1a6` | Text on black |
| `--mint` / `--amber` | `#3ccb84` / `#f2b53a` | Tag 80 / tag 81 in the payload (light pages use `#d6f5e4` and `#fdecc4` chips) |
| `--red` / `--red-on-stage` | `#d70015` / `#ff6961` | The Refused stamp and verdict |

Colour never carries meaning alone: verdicts and test results are written out. There are no gradients; tints are solid (`--brand-tint`).

**Dark mode** is its own palette on `html[data-theme="dark"]`, not an inversion: a black ground, `#1c1c1e` surfaces, `#f5f5f7` ink, and mint (`#3ccb84`) as the brand with dark text on it. Every colour that changes with the theme is a role token (`--nav-bg`, `--on-brand`, `--meta-bg`, `--sig-ink`, `--shadow`, `--ring` and others). The QR sticker is printed paper, so it stays light in both themes.

## Type

- **System font:** SF Pro on Apple devices (`-apple-system`), with self-hosted Inter elsewhere. Display text uses the SF Pro Display stack.
- **Tracking by size:**
  - Hero h1 (up to 5rem): -0.035em.
  - Section titles: -0.032em.
  - Body (17px, line height 1.47): -0.022em.
  - Small text: near 0.
- **Weights:** 700 for headings, 650 for small heads, 500 for buttons and links.
- **JetBrains Mono** only for the payload, tag IDs and values.

## Components

- **Nav:** a floating header. At the top of the page it has no chrome. Once the page scrolls, it lifts into a translucent pill: 72% `--nav-bg`, 20px blur, 180% saturation, and a hairline ring. Product and Docs open dropdown menus of icon cards; one panel serves both and slides between triggers. Menus open on hover after a 90ms intent delay, or on click or Enter, and close on Escape or an outside press. A shared-layout highlight follows the pointer across items. The right side holds the theme toggle (the new theme is revealed as a circle from the button), GitHub, and "Read the docs". Below 900px a menu button opens a grouped sheet.
- **Hero (Home):** a word-by-word headline. Below it, a stage: the printed sticker gets a mint scan line, a signal line draws from the sticker to the phone, and the three checks the phone ran step out of it. Layers move at different speeds on scroll, and a mouse tilts the phone up to 6°.
- **Inner pages:** built from one vocabulary in `src/components/Kit.tsx` and `src/pages.css`, so the five pages read as one site.
  - `PageHero`: an eyebrow, a word-by-word title, a sub, and an optional visual. It comes in three layouts: split, centred, and staged on `--soft`.
  - `SecHead`: the eyebrow, title and intro that open every section.
  - Bento tiles hold a big figure with a small `.unit`, and stay white on `--soft`.
  - `Chapters` (Merchants): sticky scrollytelling. The visual on the left swaps as each chapter crosses the middle of the viewport. Below 900px each visual sits inline under its own chapter.
  - Timelines fill as you scroll. The Protocol checks use a vertical one; the How it works payment steps use a horizontal one, which becomes a snap scroller on mobile.
  - Specimens: the real signed payload, with its tags coloured.
  - Pills for results (pass, open, warn) and severity chips for the audit.
  - Swap cards (How it works): one sticker each, stamped Verified, Refused or Warned once in view.
- **Docs:** three columns (sidebar 268px, article up to 740px, contents 220px). Below 1180px the contents column goes; below 860px the sidebar becomes a drawer. The building blocks are callouts (note, watch out, why it matters, each with an icon and a label), code blocks with copy, hairline tables, numbered steps and link cards.
- **Buttons:** pills, 48px tall. Primary is brand green; the Source button in the nav is ink. All press to 0.97 scale on pointer-down.
- **Chevron links:** brand green with a chevron that nudges 2px on hover. They are the secondary action everywhere.
- **Tiles (Home):** white, 28px radius. A wide black tile leads, then four half tiles that differ in content: phone, chips, a big figure. The phone in a tile bleeds off the bottom edge and lifts 8px on hover.
- **Phone:** a real screenshot in a thin #1d1d1f bezel with a soft drop shadow.
- **QR sticker:** a white card with a dashed tear line, generated from the real payload. The Verified or Refused stamp animates in on a critically damped spring (no bounce), from 1.5× scale and a 6px blur.
- **Segmented control (Try):** a dark pill track whose white thumb slides between attacks on a shared-layout spring. The spring can be interrupted mid-slide.
- **Switches:** iOS-style tracks, green when on. The thumb stretches while pressed.
- **Ledger, steps, threat cards and tables:** hairline rows on white. Step and threat cards are white on `--soft`, with a 22px radius.
- **Next-page link:** the closing band of every inner page, with a large line of text and a chevron that moves 6px on hover.

## Motion

- Between pages, a cross-document view transition plays. The old page fades, scales to 0.985 and softens with a blur; the new page rises 12px. The nav keeps its own transition name, so it stays still.
- Headings arrive word by word out of a soft blur. The home statement fills in word by word as it scrolls. Phones scale up out of a blur the first time they're seen. Tiles rise in, and the "10 of 12" figure counts up. Inner-page figures count up the same way, timelines fill with scroll, and sticker stamps land only once their card is in view.
- Springs (Motion) are critically damped everywhere: `bounce: 0, duration: 0.4`.
- `prefers-reduced-motion` reduces page transitions to a plain fade, and turns off springs, parallax, tilt, word reveals and hover moves.
- `prefers-reduced-transparency` and `prefers-contrast: more` make the nav solid.

## Layout

- The content width is 1120px.
- Bands are separated by background changes (bg, soft, white, black) and 4–7rem of padding.
- Breakpoints:
  - At 900px the nav collapses to the menu button and every split stacks.
  - At 600px the hero phone and sticker reflow, and the four payment steps become a snap scroller.

## Admin portal

Operate mode in the same Apple language: the task comes first, brand lives in the details.

- **Shell:** a translucent sidebar (`rgb(232 232 237 / 0.72)`, 24px blur) over a `#f5f5f7` ground. The current item is a green-tinted row. Under 860px it collapses to a top bar with a menu button.
- **Views:** a 34px large title with one line under it, then a toolbar (search field and segmented controls), then white panels with a hairline border and a 14px radius.
- **Tables:** hairline rows, a sticky translucent header, tabular numerals, money right-aligned. Every row opens a detail sheet; the first cell is a real button for keyboard users.
- **Sheets:** detail panels slide in from the right edge and leave the same way (critically damped spring). They are opaque, over a light 14% scrim. Escape closes them and focus returns to the row.
- **Status pills:** a dot and a word, never colour alone. Green for paid or live, amber for waiting or on hold, red for failed or suspended, grey for finished states.
- **Chart:** one series (settled money per day), one hue, 2px gaps, recessive dashed grid with two scale labels, a hover tooltip, and a hidden table for screen readers. No legend.
- **Destructive actions** confirm inline, beside the button, rather than in a modal.
- **Sticker designer:** controls on the left, the sticker on a grey desk on the right, drawn by the same SVG that prints. Six sticker colours (green, black, blue, red, amber, purple) all carry white text at AA contrast. The code itself is always near-black on white.
- **Light only:** the portal is used at a desk, in daylight.
