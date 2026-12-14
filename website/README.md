# SMQR Pay website

The public website for SMQR Pay. It is a static, multi-page React + TypeScript site built with Vite, and it does not depend on the rest of the repository at build time.

## Pages

| URL | Source | What it covers |
|---|---|---|
| `/` | `src/pages/Home.tsx` | What SMQR Pay is, and a tile for each page |
| `/how-it-works/` | `src/pages/HowItWorks.tsx` | The swap, the four payment steps, the five checks |
| `/try/` | `src/pages/Try.tsx` | Forge a real signed code against the real verifier |
| `/merchants/` | `src/pages/Merchants.tsx` | Per-sale codes, alerts, USSD, joining |
| `/protocol/` | `src/pages/Protocol.tsx` | Tags 80 and 81, the order of checks, adoption |
| `/research/` | `src/pages/Research.tsx` | Measurements, threat model, attack tests, team |
| `/docs/` | `src/docs/` | How the solution was researched, designed and built, taught from the project report. Hash routes (`#/code-format`), so it stays one static file |

### Docs

`src/docs/content.tsx` holds every page as data: a slug, a group, a one-line description, the report section it comes from, and the body. The reader (`src/docs/App.tsx`) has a grouped sidebar, an "On this page" list that tracks scrolling, previous and next links, and ⌘K search. Search renders each page once, on first open, and splits it at its `H2` headings. To add a page, add an entry to `DOCS`; the sidebar, search and pager pick it up. Keep claims to what the report states, and describe anything it marks "to fill" as pending.

### Appearance

Light and dark are both designed. The choice (Auto, Light or Dark) is stored in `localStorage` under `smqr.theme`. An inline script in every page's `<head>` applies it before first paint, and `src/theme.ts` handles changes. Screens that were also captured in dark mode (`*-dark.jpg`) follow the theme.

### Admin portal

`/portal/` (`portal/index.html`, source in `src/portal/`) is the staff console: an overview, every payment with filters and totals, merchants (verify, suspend, see tills and stickers), customers, QR codes, and a sticker designer that issues, prints (true size in millimetres) and downloads PNG or SVG. It is not linked from the public pages and is marked `noindex`.

- It talks to the API at `VITE_API_URL` (default `http://localhost:8080`). Set it at build time: `VITE_API_URL=https://api.example.com npm run build`.
- The API must list the portal's origin in `CORS_ORIGINS`.
- Admins sign in with their phone number and a texted code. Only users with the admin role get in.
- Routes are in the hash (`#/payments?status=failed`), so the portal needs no rewrites either.
- The sticker renderer (`src/portal/sticker.ts`) draws the same layout as the app's `Sticker` component; change both together.

Each page is its own HTML file (`index.html`, `try/index.html`, and so on). Each one mounts its React component through `src/entry.tsx`, and all of them share the layout in `src/site.tsx`. To add a page:
1. Create its folder and HTML file.
2. Add it to `PAGES` in `src/site.tsx`.
3. Add it to `build.rollupOptions.input` in `vite.config.ts`.

Shared facts live in `src/content.ts`. The inner pages share their building blocks: the components are in `src/components/Kit.tsx` and the styles in `src/pages.css`. See `DESIGN.md`.

The "Try to forge it" section runs the real SMQR verifier in the browser against test vector E2, a real signed code. The verifier source is copied into `src/smqr/` from `packages/smqr/src`, so the site builds on its own. After changing the verifier, run `npm run sync-verifier` (or `make web-sync` from the repo root) and commit the copy.

## Run it

Needs Node 20 or later.

```sh
npm ci
npm run dev        # http://localhost:5173
npm run build      # static files in dist/
npm run preview    # serve dist/ locally
```

From the repo root: `make web-dev`, `make web-build`, `make web-preview`.

## Deploy

`npm run build` writes a plain static site to `dist/`, with one folder per page. Clean URLs such as `/try/` work on every host with no rewrite rules. All asset paths are relative (`base: "./"`), so the site works at a domain root or under a sub-path. There are no server functions, environment variables or redirects.

| Host | Settings |
|---|---|
| Netlify, Vercel, Cloudflare Pages | Root directory `website`, build command `npm run build`, output directory `dist` |
| GitHub Pages | Build `website/dist` in a workflow and upload it as the Pages artifact |
| Any web server or bucket | Copy the contents of `dist/` |

## Screenshots

`public/screenshots/*.jpg` are real screens from the iOS simulator, showing sample data. To refresh them, boot a simulator, start Metro and run `make screenshots` from the repo root. That runs `apps/mobile/scripts/capture-screenshots.mjs`, which also updates `docs/screenshots/` for the main README.

## What the page may claim

Every figure on the page comes from the thesis (`QR-thesis-CS22-3.pdf`) or the repository's tests. Results that were not measured are labelled as such. Do not add user numbers, partners or usability scores that have not been measured. `PRODUCT.md` at the repo root lists what is and is not on hand.
