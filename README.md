# Vault

Vault sorts a client's year-end documents into the folders a preparer actually works from, then lets that preparer search the same pile. It is a Paypers pitch slice for an accounting firm, not a second ledger and not a practice-management suite.

The demo firm is **Northline Ledger**. The three clients are fictional: **Pepoer Studio** (Ploy), **Harbor Bakehouse**, and **Lumen Clinic**. Nothing in the sample files is a real person or a real business.

## Run it

On a Mac with Docker Desktop:

```bash
cp .env.example .env
# Put the Jev key in .env if you want live classification. The demo still
# files every sample if the key is missing or the API is down.
make up
```

`make up` is `docker compose up --build`. The app is at <http://localhost:8080>. Postgres, the Rust API, and the web app start together. Migrations run on API boot. The first boot seeds the firm, eight already-sorted files for Harbor and Lumen, and three firm-wide rules. Pepoer Studio starts empty on purpose.

In the app, stay on Pepoer Studio and press **Sort the year-end pile**. Nine files file one by one. Staples goes to Expenses because a rule says so. The W-2 and the payroll register do too. The coffee photo goes to Jev when the key works.

Reset the database and uploaded files:

```bash
docker compose down -v
```

Backend tests, no database and no network:

```bash
make test
```

## What you can do

- Drop many PDFs and images at once. Other types are stored, named, and filed from the filename. They are not rejected.
- Folders, per client: Income, Expenses, Payroll, Bank Statements, Tax Forms, Invoices, Receipts, Other.
- Rules on vendor, filename, or full text (`contains`, or a regular expression via `matches`). Higher priority wins. A hit files the document and Jev is not called.
- Search across filename, extracted text, and vendor. A rule can also be a saved search.
- Move a file by hand. That sticks; **Apply rules** will not overwrite a manual move.
- Confidence is shown. Under 0.72, or a low "does this fit one folder?" score paired with confidence under 0.90, the file is marked Needs review.

## Architecture

```
browser :8080  →  nginx (web)
                    /api  →  Rust / axum :3000  →  Postgres 16
                                      ↘  Jev  POST /v1/systemone
                                      ↘  files on a Docker volume
```

Classification, in order:

1. **Rules.** Preparer patterns. Deterministic. Tested without a network.
2. **Jev** (`jev-latest` on `https://api.typesafe.ai/v1/systemone`) when no rule matches and `JEV_API_KEY` is set. One request asks a Choice for the folder, a Noul for whether a single folder fits, and Choices that pick the vendor, the total, and the document date from spans a regex already found. Code copies the chosen span and parses it. Jev does not invent the amount. PNG and JPEG pages are attached with the `TypeSafe-Danger-Zone-Images: true` header, resized into Jev's pixel limits. TypeSafe still marks images as not production-ready.
3. **Keywords.** If the key is missing, the call fails, or the answer is unusable, phrase matching files the document so the demo still completes.

The seed path does not call Jev, so a cold start does not depend on the network. The pile button does.

Text comes from the PDF text layer, from plain text and CSV, and from a `vault-text` PNG chunk on the generated samples. A photo with none of those is classified from its filename and, when Jev accepts the pixels, from the image.

## Decisions

- **English only.** The sample documents and the UI are English. Paypers itself is Thai; this pitch is not.
- **No accounts.** The laptop is the trust boundary. Do not put this on an open network.
- **Eight folders**, split so an invoice (asks to be paid) is not a receipt (already paid), and Expenses is where a firm rule can send a receipt it does not want left in Receipts. Staples is that example.
- **Rules beat the model on purpose.** Skipping the API call is the feature, not a shortcut. The detail line says which rule fired.
- **Astryx for the controls, Paypers for the color.** Buttons, inputs, cards, headings, and badges are Astryx (`@astryxdesign/core` 0.7.17, neutral theme, Tailwind v4 bridge). Color, type, and shadow follow `DESIGN.md` in [paypers-ai/paypers-landing](https://github.com/paypers-ai/paypers-landing): indigo `#444fbf`, link `#303994`, income green `#43a824` only on money in, IBM Plex Sans Thai, blue-tinted shadow, no gray drop shadow, no decorative emoji.
- **Demo names** stay inside the Paypers fiction where it exists (Pepoer, Ploy) and use Harbor Bakehouse, Lumen Clinic, and Mira Chen elsewhere. No Acme, no John Doe.
- **Jev key** lives in gitignored `.env`. `.env.example` has a placeholder. Compose reads `.env`. A placeholder or a blank key turns Jev off.
- **Postgres** is the only database. Schema is `backend/migrations`, applied by the API on boot.

## Layout

| Path | What |
|---|---|
| `backend/` | Rust API, classifier, rules, tests |
| `frontend/` | Vite, React 19, Tailwind v4, Astryx |
| `samples/` | Generated PDFs and one receipt image. Regenerate with `python3 scripts/generate_samples.py` |
| `docs/market-research.md` | Competitor notes for the pitch |
| `pitch/index.html` | The slide deck. Arrow keys move. |

## Tests

`make test` covers rule priority, a rule outranking a confident Jev answer, keyword folders, money and date parsing, filename patterns, client-scoped rules, a broken regular expression, and reading a PDF text layer. It does not call Jev and does not need Postgres.

## Open issues

- No login, no audit log beyond the classifier label, no multi-firm tenancy.
- No publish to Xero, QuickBooks, or Google Drive.
- No true OCR for an arbitrary phone photo beyond what Jev can see, and TypeSafe still calls image input a prototype.
- Vendor and total extraction only chooses among regex spans (or a vendor already stored). A photo with no text layer can file correctly and still have a blank vendor.
- Apply rules does not re-ask Jev. It only re-runs rules, and it leaves manual moves alone.
- English documents only.
- The web bundle is one large JavaScript file. Fine for a local pitch, not a public launch.
