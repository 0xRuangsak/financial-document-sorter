# Clerkbox website

The public site for Clerkbox, the smart vault for small tax and bookkeeping practices ("Drop the pile. Share the vault."): landing page with pricing, comparison and FAQ (`index.html`), an in-browser demo (`demo.html`: sort the pile, records, checklist, and a mocked client share panel) and an unlinked owner dashboard (`stats.html`). Static files only, no backend and no secrets. Live at https://0xruangsak.github.io/financial-document-sorter/.

## Run it locally

```sh
cd site
npm ci
npm run build                          # writes dist/
python3 -m http.server 8080 -d dist    # open http://localhost:8080/
```

`npm run serve` does both steps. Every URL in the site is relative, so it also works under the `/financial-document-sorter/` path on GitHub Pages. Counters are not hit from `localhost` unless you add `?count` to the URL.

## Files

| Path | What |
|---|---|
| `index.html`, `demo.html`, `stats.html` | The pages |
| `src/config.js` | **The one file to edit:** waitlist endpoint, counter namespace and keys |
| `src/main.js` | Mobile menu, checkout modal, waitlist forms |
| `src/demo.js`, `src/engine.js`, `src/thumbs.js` | Demo UI (filing list, records view, checklist, mocked share panel), filing logic (manual move > rules > AI), document thumbnails |
| `src/counter.js`, `src/stats.js` | Counter calls; stats page |
| `src/input.css` | Tailwind v4 source (brand tokens); compiled to `dist/css/site.css` |
| `data/demo.json` | Demo data: the Ortiz Design Studio LLC pile, the 3 firm rules, each document's AI suggestion, precomputed result and `record` (type, payer, year, key amount, account last-4, auto-name), the request `checklist` (statuses are derived from the sorted docs by `docType`) and `readyForClient` |
| `img/` | Logo files copied from `brand/`, and `og-image.png` |
| `tools/og.html`, `tools/render-og.cjs` | Source and renderer for `og-image.png` (`node tools/render-og.cjs`, needs Playwright) |
| `tools/sync-demo.mjs` | Recomputes the precomputed fields in `data/demo.json` after you edit it |
| `build.mjs` | Build: Tailwind + copies only pages, `src/*.js`, `data/` and `img/` into `dist/` |

Deploys run from `.github/workflows/pages.yml` on every push to `main` that touches `site/`. In the repo's **Settings → Pages**, the source must be **GitHub Actions** (the workflow tries to switch it on itself).

## Product analytics

`src/analytics.js` loads PostHog (US cloud; key and host in `src/config.js`) on every page through the official async snippet: autocapture, pageviews and page leaves, masked session recordings, the `src` super-property from `?ref=` / `utm_source`, and the funnel events. It does nothing under Do Not Track or Global Privacy Control, on localhost without `?count`, or when an ad blocker stops it; every call is wrapped in `track()`, which never throws. Events, properties and funnel definitions: [`../docs/analytics.md`](../docs/analytics.md).

## Reading the counts

Open https://0xruangsak.github.io/financial-document-sorter/stats.html (not linked, `noindex`). Or ask the counter directly; reading never increments:

```sh
for k in checkout-season-pass checkout-solo checkout-practice checkout-firm demo-start demo-rule-added demo-share-open waitlist-signup; do
  printf '%-22s ' "$k"; curl -s "https://abacus.jasoncameron.dev/get/clerkbox-site/$k"; echo
done
```

A key that was never hit answers `{"error":"Key not found"}` (that's 0). Counters use the free [Abacus](https://abacus.jasoncameron.dev) API (no account, CORS open). Keys expire after 6 months without a hit, and anyone could hit them, so treat the numbers as a rough signal.

What is counted:

| Key | Counts |
|---|---|
| `checkout-season-pass`, `checkout-solo`, `checkout-practice`, `checkout-firm` | Each "Get started" click per plan |
| `demo-start` | The first "Sort the pile" press per demo page load |
| `demo-rule-added` | Each rule added in the demo |
| `demo-share-open` | Each time the demo's "Share with client" panel is opened |
| `waitlist-signup` | Each valid waitlist submit |

The share panel is a mock: its link (`https://clerkbox.example/s/demo-…`) is illustrative, files dropped into its upload zone go nowhere, and the "Ready for you" download is a one-page sample PDF generated in the browser.

## Where waitlist emails land

Both forms (the early-access section and the checkout modal) post to the owner's **Google Form** (`WAITLIST_ENDPOINT` and `WAITLIST_FIELDS` in `src/config.js`). Open that form in Google Forms → **Responses** (or its linked Sheet) to see each signup:

| Form field | Holds |
|---|---|
| `entry.475114912` | The email address |
| `entry.1042310679` | The plan whose "Get started" was clicked (`season-pass`, `solo`, `practice`, `firm`), or `waitlist` for the early-access section |

The browser posts `application/x-www-form-urlencoded` with `mode: 'no-cors'`, so the reply is opaque; the page shows "You're on the list" once the request resolves and an error only if the network call fails. The Abacus `waitlist-signup` counter still counts every valid submit. Bots that fill the hidden honeypot field are ignored.
