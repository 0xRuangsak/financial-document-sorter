# Clerkbox

**Drop the pile. Share the vault.**

Clerkbox is a smart vault for 1–10 person tax and bookkeeping practices in the US, UK, Canada and Australia. Upload a client's dump of PDFs and phone photos. Clerkbox files them into structured records and folders you can share like Google Drive, so clients can upload, see what's still missing, and download what's ready.

- **Organize.** Your rules run first, the AI (Jev, a cloud API) second. Each document becomes a record: type, tax year or period, payer or issuer, key amount and date, account last-4, the client's file name and a suggested name (`2025_W2_LakeviewCreativeAgency.pdf`), its folder, why it went there, and how sure Clerkbox is. Client → tax year → eight folders. Overrides stick, and one rule both files and searches.
- **Checklist.** A request list per client, compared with what has arrived: Received, Needs review, Missing.
- **Share.** One revocable link per client, no client account. The client uploads, sees the same checklist (labels and status only), and downloads files you marked ready.

This repository holds three things:

| Path | What | Where it runs |
|---|---|---|
| `backend/`, `frontend/` | The app: Rust API, Postgres, React web app | `make up` on your machine |
| `site/` | The public website: landing page, in-browser demo, pricing with a counted "checkout isn't live yet" modal | GitHub Pages, https://0xruangsak.github.io/financial-document-sorter/ |
| `pitch/`, `landing/` | The pitch deck and the in-app early-access page | Served by the app at `/pitch/` and `/landing/` (never published to Pages) |

Brand (logo, colours, type, tone of voice): [brand/README.md](brand/README.md). UX research behind the app: [docs/ux-research.md](docs/ux-research.md). Competitors: [docs/competitors-2026.md](docs/competitors-2026.md).

## Run the app

With Docker running:

```bash
make up
```

The first run copies `.env.example` to `.env`, builds the images (a few minutes, for the Rust API), starts Postgres, the API and the web app, waits until they answer, and prints:

```
  Clerkbox is running.

  Sign in         dana@fernhill-tax.example / clerkbox-demo   from .env; change it before anyone else can reach this
  App             http://localhost:8080/
  Demo pile       http://localhost:8080/#/ortiz/inbox   Ortiz Design Studio's 13 unsorted files (US)
  To check        http://localhost:8080/#/ortiz/review   the review queue, after a sort
  Checklist       http://localhost:8080/#/ortiz/checklist   what Ortiz still owes you; Share with client is top right
  Rules           http://localhost:8080/#/rules   write a rule and see what it would match before saving
  Pitch deck      http://localhost:8080/pitch/   arrow keys move, N shows speaker notes
  Landing page    http://localhost:8080/landing/   early-access sign-up; emails go to the signups table
  API health      http://localhost:8080/api/health
```

**Ctrl+C stops everything and removes the containers, the network, and the database and upload volumes.** The next `make up` starts from the seeded demo again. Built images stay, so the second start takes seconds.

| Command | What it does |
|---|---|
| `make up` | Build, start, print the links, follow the API log. Ctrl+C cleans up. |
| `make down` | Remove a stack started some other way (for example `docker compose up -d`), volumes included. |
| `make clean` | Everything `make down` removes, plus the images this project built. |
| `make test` | Backend tests, a frontend type-check and build, and a build of the public site. The few database tests run when `CLERKBOX_TEST_DATABASE_URL` points at a Postgres (CI sets it) and skip otherwise. |
| `CLERKBOX_PORT=8090 make up` | Use another port when 8080 is taken. |

**Sign in** with the demo owner account from `.env`: **dana@fernhill-tax.example** / **clerkbox-demo** (`CLERKBOX_ADMIN_EMAIL` / `CLERKBOX_ADMIN_PASSWORD`; `make up` adds them to an older `.env` that lacks them). Change both before anyone else can reach the server; on the next boot the account takes the new password and every existing session is signed out.

Put a Jev key in `.env` (`JEV_API_KEY=…`) for live AI filing. Without it, rules and keyword reading file every sample, so the demo always completes.

### Develop without Docker

With Postgres 16 at `postgres://clerkbox:clerkbox@127.0.0.1:5432/clerkbox` (or `DATABASE_URL` set):

```bash
cd backend && SAMPLES_DIR=../samples cargo run
```

```bash
cd frontend && npm ci && npm run dev
```

The web app is then at <http://localhost:5173> and proxies `/api` to port 3000.

## The demo (about two minutes)

The demo practice is **Fernhill Tax & Bookkeeping** (fictional). Its clients:

| Client | Country | Currency | Tax year | State at start |
|---|---|---|---|---|
| Ortiz Design Studio LLC | US | USD | 2025 | 13 unsorted files in the inbox |
| Bramble & Rye Bakery Ltd | UK | GBP | 2024–25 | Already sorted |
| North Pine Plumbing Inc. | Canada | CAD | 2025 | Already sorted |
| Saltwater Physio Pty Ltd | Australia | AUD | 2024–25 | Already sorted |

1. Open **Demo pile**. Ortiz's 13 files sit in the inbox as a pile: a W-2, a 1099-NEC, a 1099-MISC, a bank statement, a Staples receipt, a phone photo of a coffee receipt, invoices, a payroll register, a payout summary, a mileage log and a note from the client. They are already searchable; nothing is filed yet.
2. Press **Sort 13 files**. Each paper leaves the pile and lands in a folder; the progress panel shows the file, the folder, how it was filed and a confidence badge. The W-2 and 1099s go by the rule *Tax forms by filename*, the payroll register by *Payroll registers*, and Staples goes to **Expenses** by the firm rule *Staples is always Expenses* even though the page reads like a store receipt.
3. The run ends with **Check N files**. Each flagged file says why in one sentence. Keep it with **E**, move it with **1–8** (folders in list order), skip with **S**. The next one opens by itself.
4. Move the Adobe invoice to **Expenses**. Clerkbox offers **Always file Adobe in Expenses?** for this client or every client. One click makes it a rule, and it can be undone right there.
5. Open **Rules**. Start a rule (for example *text contains "mileage" → Expenses*) and the preview lists every file it matches across clients before you save, and how many it would move. Files you moved by hand are never overwritten.
6. Search **Adobe** (press **/** to jump to the box). Filter the results by folder, by how they were filed, or to files still to check. Matches in other clients are listed underneath.
7. Open any filed document: the **Record** panel shows its type, period, payer, amount and account last-4, and the client's file name beside Clerkbox's suggested name. **Use suggested name** or **Edit name** keeps it; the original stays.
8. Open **Checklist** in the sidebar: 9 items for Ortiz, with the **1099-INT** and **Photo ID** missing and the phone-photo receipt and mileage log waiting for review.
9. Press **Share with client** → **Make a link** → **Open as your client**. The client page (`#/share/<token>`) shows the checklist, an upload box that drops files into Ortiz's inbox, and **Ready for you** with the firm's engagement letter. Toggle **Ready for Ortiz** on any filed document to offer it there. **Turn off** the link and the page stops opening.
10. Open **Bramble & Rye** to see GBP amounts and UK dates, or **Saltwater Physio** for AUD.
11. **Reset the demo pile** (under the folders) runs it again without a restart.

## What the app does

- **Drop zone and inbox.** Drop files anywhere on a client's page, or press **Choose files**. Up to 25 at a time, 12 MB each. Text is read on arrival (PDF text layer, text files, `.xlsx` cells, and the text carried by the generated sample photo), so the inbox is searchable before anything is filed. Programs and archives are refused with a reason; a damaged file asks for a new copy; a file the client already sent is reported, not added twice; a file that also sits in another client is flagged.
- **Sort with live progress.** Sort files the inbox one document at a time over server-sent events. The pile shrinks, folder counts tick up, and the last few filings are listed with folder, method and confidence.
- **Eight folders per client:** Income, Expenses, Payroll, Bank Statements, Tax Forms (W-2, 1099, P60, P45, T4, T5, PAYG/income statement…), Invoices (asks to be paid), Receipts (proof it was paid), Other.
- **Why and how sure, on every file.** One sentence says why a file is where it is ("Your rule *Staples is always Expenses* sent it to Expenses."). Confidence shows as **Sure** (≥ 90%), **Likely** (72–89%) or **Check** (< 72% or flagged), always with the number. A file you moved says **Set by you**.
- **Review queue (To check).** Low-confidence files wait with their reason. One-by-one checking with keyboard triage (E keep, 1–8 move, S skip), or one-click **Keep** on each row.
- **Overrides that stick.** Change a folder and the file moves at once, with Undo (or Ctrl+Z). **History** lists every hand change with **Put back**. Re-running rules never overwrites a hand move, and says which files it left alone.
- **Rules.** On the vendor, the file name or the text (`contains`, or a regular expression). Higher priority wins. A rule hit files the document and the AI is not called. The rules builder shows a **live preview** of matches and what it would move before you save. Any rule can sit in the sidebar under **Files by rule**: the same rule files and searches.
- **Search.** Every word must appear in the file name, vendor, folder or text; a typo falls back to close matches and says so. Filter results by folder, method or to-check. Matches in other clients are listed with their amounts.
- **Records and names.** Every document gets a record (`backend/src/records.rs`): type (W-2, 1099-NEC/MISC/INT, P60, P45, T4, T4A, PAYG summary, bank statement, payroll register, receipt, invoice, mileage log, engagement letter, photo ID…), period (2025, 2024-25, 2025-12, 2025-11-02), payer or issuer, account last-4, and a suggested name. The firm can keep the suggestion or type its own; the stored file and the client's name are untouched.
- **Checklist.** Each client has a request list (seeded from `samples/manifest.json`). An item is **Missing** until a document of its type arrives, **Needs review** while any match is in the inbox or flagged, and **Received** after that.
- **Client share.** **Share with client** makes a link that works for 7, 30 (default) or 90 days, or until turned off. Its token is random (64 hex characters, 244 random bits) and stored only as a SHA-256, so the link is shown once. The client opens `#/share/<token>`; the fragment never reaches a server, and the page sends the token to the API in an `X-Share-Token` header, never in a path, so it is not in access logs. The client sees that client's checklist (labels and status only), files the firm marked ready, and an upload box; uploads land in the client's inbox marked as sent by the client. A wrong, expired or turned-off link answers "not found" and the page says "This link isn't open". Clients need no account.
- **Global.** Each client has a country (US, UK, CA, AU). Amounts show in the document's currency ($, £, CA$, A$); a bare "$" takes the client's currency. Dates read day-first for UK and Australian clients (`05/04/2025` is 5 April) and display in that country's style. Tax years show as 2025 or 2024–25.
- **Accessible.** Keyboard reachable throughout, visible focus, live regions for sort progress and rule previews, reduced-motion respected, and the layout works down to phone width.

## The public site (`site/`)

A static site published to GitHub Pages by `.github/workflows/pages.yml` on every push to `main` that touches `site/`. The workflow builds `site/` and uploads **only `site/dist`**, so the app, the pitch and the rest of the repository are never published. The repository stays private.

- **Landing page** with how it works, pricing, FAQ and an early-access email form.
- **In-browser demo** with no sign-up: Ortiz Design Studio's pile from precomputed JSON (`site/data/demo.json`). **Sort the pile** animates each file into its folder with reason and confidence; add a rule and watch it override the AI and filter search; then see the records, the checklist (1099-INT and Photo ID missing) and **Share with client**, a clearly labelled mock of the client's view with upload, checklist, a ready engagement letter and revoke.
- **Pricing:** Season Pass $79 one-time (60 days), Solo $19/mo, Practice $49/mo, Firm $129/mo. Every checkout button opens a modal that says checkout isn't live yet and offers early access. No card fields.

Run it locally: `cd site && npm ci && npm run serve` (then http://localhost:8080/). More in [site/README.md](site/README.md).

### Product analytics (PostHog)

Every site page loads PostHog (US cloud) with autocapture, `$pageview`/`$pageleave`, session recordings with every input masked, and named funnel events: `landing_view`, `section_view`, `pricing_view`, `scroll_depth`, `cta_click`, `outbound_click`, `checkout_click`, `checkout_not_ready_shown`, `waitlist_submit`, `waitlist_error`, `demo_start`, `demo_step`, `demo_complete`. A `src` super-property comes from `?ref=` or `utm_source` (`reddit`, `x`, `hn`, `indiehackers`), so launch links like `…/financial-document-sorter/?ref=hn` can be compared. It is skipped entirely under Do Not Track or Global Privacy Control, skipped on localhost unless `?count`, and harmless when an ad blocker stops it. Every event, property and funnel: [docs/analytics.md](docs/analytics.md). The Abacus counts below stay as the backup.

### Reading the counts

Clicks and signups are counted with the free [Abacus](https://abacus.jasoncameron.dev) counter API, namespace `clerkbox-site` (set in `site/src/config.js`). No personal data is sent.

| Key | Counts |
|---|---|
| `checkout-season-pass`, `checkout-solo`, `checkout-practice`, `checkout-firm` | Each "Get started" click on that plan |
| `demo-start` | The first "Sort the pile" press per demo page load |
| `demo-rule-added` | Each rule added in the demo |
| `demo-share-open` | Each time the demo's "Share with client" panel opens |
| `waitlist-signup` | Each valid early-access submit (both forms) |

Open https://0xruangsak.github.io/financial-document-sorter/stats.html (unlinked, `noindex`), or read a key directly; reading never increments it:

```bash
for k in checkout-season-pass checkout-solo checkout-practice checkout-firm demo-start demo-rule-added demo-share-open waitlist-signup; do printf '%-22s ' "$k"; curl -s "https://abacus.jasoncameron.dev/get/clerkbox-site/$k"; echo; done
```

`{"error":"Key not found"}` means 0. Keys expire after six months without a hit, and anyone can hit them, so treat the numbers as a rough signal. Visits from `localhost` are not counted unless the URL has `?count`.

### Where waitlist emails land

Both early-access forms (the section on the landing page and the checkout modal) post to the owner's **Google Form**, so emails land in that form's **Responses** tab (and its linked Google Sheet, if one is connected). Each response has the email (`entry.475114912`) and the plan whose "Get started" was clicked (`season-pass`, `solo`, `practice`, `firm`), or `waitlist` for the landing-page section (`entry.1042310679`). The endpoint and field ids are in `site/src/config.js`. The in-app `/landing/` page is separate: its emails go to the app's own `signups` table (see Layout below).

## Architecture

```
browser :8080  →  nginx (web)      /pitch/    →  pitch/   (read-only mount)
                                   /landing/  →  landing/ (read-only mount)
                    /api  →  Rust / axum :3000  →  Postgres 16
                                      ↘  Jev  POST /v1/systemone
                                      ↘  files on a Docker volume

GitHub Pages  ←  .github/workflows/pages.yml  ←  site/ (static, built with Tailwind)
```

A file is **waiting** (`folder_slug = 'inbox'`, classifier `pending`) after an upload or on first boot, and **filed** after a sort or a manual move. `POST /api/clients/:id/sort` streams each filed document. A sort claims each file before classifying it, so two sorts never file the same document twice, and a crash hands claimed files back to the inbox on the next boot. `POST /api/rules/preview` answers the rules builder's live preview without saving anything.

The vault endpoints (firm, signed in): `GET /api/clients/:id/checklist`, `GET|POST /api/clients/:id/shares` (`{"days": 7|30|90|0}`, 0 = until turned off), `DELETE /api/shares/:id` (turn off), `PATCH /api/documents/:id/name` and `/ready`. Client-facing, with the token in `X-Share-Token`: `GET /api/share`, `GET /api/share/files/:id` (ready files only) and `POST /api/share/upload`. Sign-in: `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`. Tables are in migrations `007_vault.sql` and `008_auth.sql` (`firm_users`, `firm_sessions`, share `expires_at`); earlier migrations are never edited.

Classification, in order:

1. **Rules.** The practice's own patterns. Deterministic, tested without a network.
2. **Jev** (`jev-latest`) when no rule matches and `JEV_API_KEY` is set. One request asks for the folder, whether a single folder fits, and which of the regex-found spans are the vendor, total and date. Code copies the chosen span and parses it; the AI does not invent amounts. Images are sent with TypeSafe's image header; TypeSafe still marks image input as not production-ready.
3. **Keywords.** If the key is missing, the call fails, or the answer is unusable, phrase matching files the document (US, UK, Canadian and Australian form names and terms) so the demo always completes.

The seed path never calls Jev, so a cold start does not depend on the network.

## Decisions

- **Rules beat the AI on purpose.** Skipping the model call is the feature. Every file says which rule moved it.
- **Nothing is silently misfiled.** Below 0.72 confidence, or a weak "does one folder fit?" score under 0.90, a file goes to To check with its reason.
- **Inbox first.** The pile exists on screen before anything is filed, and nothing is filed until someone presses Sort.
- **Eight fixed folders**, split so an invoice (asks to be paid) is not a receipt (already paid), and Expenses is where a practice rule can send a receipt it does not want in Receipts (Staples).
- **Plain words on screen.** Classifier names (`rule`, `jev`, `keyword`, `manual`) show as "Rule", "AI", "Words in the file" and "You". Labels live in `frontend/src/labels.ts`.
- **Astryx for the controls, Clerkbox for the look.** Components are Astryx (`@astryxdesign/core`). The Clerkbox theme (`frontend/themes/clerkbox`) is made with the Astryx theme editor: teal `#0F766E` accent, Inter, ink text on a paper background, 8 px corners, light only. Change it with `npx astryx experimental theme editor set clerkbox …`.
- **English only.** The app, samples, site and deck are English. Form names follow each country (W-2, P60, T4, PAYG).
- **One owner sign-in, no team accounts yet.** Every firm API route needs a session: one owner account seeded from `CLERKBOX_ADMIN_EMAIL` / `CLERKBOX_ADMIN_PASSWORD`, argon2id password hash, and an HttpOnly, SameSite=Lax session cookie (Secure when `CLERKBOX_PUBLIC_ORIGIN` is https) that lasts 7 days, stored server-side as a SHA-256. Public routes are only `/api/health`, sign-in and sign-out, the client share routes, and `/api/signups` (the `/landing/` early-access form; it stays public so the form works). Sign-in, share and sign-up routes are rate-limited per client address in memory (10, 60 and 10 a minute); nginx supplies the address in `X-Real-IP`. CORS answers only `CLERKBOX_PUBLIC_ORIGIN` (default `http://localhost:<CLERKBOX_PORT>`). Request logs name method and path only, never headers. Serve it over HTTPS before anyone outside your network can reach it.
- **Demo content is fictional.** Fernhill Tax & Bookkeeping, its preparers and its four clients are invented. Staples and Adobe appear as everyday vendors only.
- **Jev key** lives in the gitignored `.env`. A placeholder or blank key turns the AI off.

## Layout

| Path | What |
|---|---|
| `backend/` | Rust crate `clerkbox-api`: HTTP API, classifier, rules, extraction, tests. Migrations in `backend/migrations`, applied on boot. |
| `frontend/` | Vite, React 19, Tailwind v4, Astryx. Theme in `frontend/themes/clerkbox/`. |
| `samples/` | Generated English sample documents and `manifest.json` (clients with country and checklist, the sorted library, the seeded rules, the Ortiz pile, and `firm/`, the engagement letter the firm shares back). Regenerate with `python3 scripts/generate_samples.py`. |
| `site/` | Public website and in-browser demo (GitHub Pages). |
| `pitch/` | The Clerkbox pitch deck, served at `/pitch/`. Arrow keys move, N shows notes, F full screen, print for a PDF. |
| `landing/` | Early-access page served at `/landing/`. Emails go to `POST /api/signups` and the `signups` table; read them with `docker compose exec db psql -U clerkbox -c "select email, source, plan, created_at from signups"` while `make up` runs (Ctrl+C deletes the database, so copy them out first). |
| `brand/` | Logo, wordmark, favicon, colours, type, tone of voice. |
| `docs/` | Smart-vault positioning (`smart-vault.md`), site analytics events and funnels (`analytics.md`), UX research, competitor notes, market research. |
| `scripts/up.sh` | What `make up` runs. |

## Tests

`make test` runs the backend tests, type-checks and builds the frontend, and builds the public site (`site/`), so a change that would break the Pages deploy fails locally and in CI. The backend tests cover rule priority, a rule outranking a confident AI answer, keyword folders for US/UK/CA/AU documents, money in USD/GBP/CAD/AUD, US and day-first dates, currency fallback to the client's country, filename patterns, client-scoped rules, broken regular expressions, PDF text layers, spreadsheets, the sample photo's embedded text, file-type safety, review flags and their reasons, the landing page's email check, an end-to-end check that every shipped sample lands in its intended folder with the seeded rules, records and checklist status, and the security layer: argon2 hashing, session cookies, share lifetimes and the rate limiter, plus HTTP tests through the real router that every firm route answers 401 without a session, share routes need the `X-Share-Token` header (a token in the path opens nothing), CORS answers only the configured origin, and share requests hit 429 after the limit. Two tests need Postgres: the owner signs in and out, and expired or turned-off links answer 404. They create their own database from `CLERKBOX_TEST_DATABASE_URL` and skip without it:

```bash
docker run -d --rm --name clerkbox-testdb -e POSTGRES_PASSWORD=test -p 55432:5432 postgres:16-alpine
```

```bash
CLERKBOX_TEST_DATABASE_URL=postgres://postgres:test@127.0.0.1:55432/postgres make test
```

No test calls Jev. CI (`.github/workflows/test.yml`) runs everything, with a Postgres service for the database tests, on every pull request.

## Open issues

- One owner account only: no team members, roles, password reset or two-factor sign-in yet. No audit log beyond the classifier label, no multi-practice tenancy.
- Rate limits live in one API process's memory and reset when it restarts.
- No publish to Xero, QuickBooks, Drive or a practice-management tool.
- No true OCR for an arbitrary phone photo beyond what Jev can see; the sample photo carries its text.
- Re-run rules does not re-ask the AI; it only re-runs rules and leaves hand-moved files alone.
- Accuracy has not been measured on real client piles. Do not quote a number until it has.
