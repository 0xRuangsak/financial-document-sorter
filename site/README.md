# Clerkbox website

The static website for Clerkbox ("Drop the pile. Share the vault."): a landing page with how it works, a comparison, an open-source note and an FAQ (`index.html`), an in-browser demo (`demo.html`: sort the pile, records, checklist, and a mocked client share panel) and a branded `404.html`. Static files only: no backend, no secrets, no analytics, no cookies and no forms. The project is archived; see the repository's main README.

## Run it locally

```sh
cd site
npm ci
npm run build                          # writes dist/
python3 -m http.server 8080 -d dist    # open http://localhost:8080/
```

`npm run serve` does both steps. Every URL in the pages is relative, so the site also works under a sub-path such as `/financial-document-sorter/` on GitHub Pages. `404.html` sets `<base href="/financial-document-sorter/">` so it renders at any missing depth there; change it if you publish under another path.

## Files

| Path | What |
|---|---|
| `index.html`, `demo.html`, `404.html` | The pages |
| `src/main.js` | Mobile menu, and opening an FAQ answer a link points to |
| `src/demo.js`, `src/engine.js`, `src/thumbs.js` | Demo UI (filing list, records view, checklist, mocked share panel), filing logic (manual move > rules > AI), document thumbnails |
| `src/input.css` | Tailwind v4 source (brand tokens); compiled to `dist/css/site.css` |
| `data/demo.json` | Demo data: the fictional Ortiz Design Studio LLC pile, the 3 firm rules, each document's AI suggestion, precomputed result and `record` (type, payer, year, key amount, account last-4, auto-name), the request `checklist` (statuses are derived from the sorted docs by `docType`) and `readyForClient` |
| `img/` | Logo files copied from `brand/`, and `og-image.png` |
| `tools/og.html`, `tools/render-og.cjs` | Source and renderer for `og-image.png` (`node tools/render-og.cjs`, needs Playwright) |
| `tools/sync-demo.mjs` | Recomputes the precomputed fields in `data/demo.json` after you edit it |
| `build.mjs` | Build: Tailwind, then copies only the pages, `src/*.js`, `data/` and `img/` into `dist/` |

`.github/workflows/pages.yml` publishes `dist/` to GitHub Pages on every push to `main` that touches `site/`; it uploads only the built site. `make test` and CI build it on every pull request.
