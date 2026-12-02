# Faem

Faem sorts a client's pile of documents into the folders a preparer actually works from, then lets that preparer search the same pile. It is a product of its own for accounting offices, not a second ledger and not a practice-management suite. Its name comes from แฟ้ม ("folder"), and its mascot is Muek the octopus: see [brand/](brand/README.md).

The code still says `vault` in a few places nobody sees: the Rust crate, the Compose project, the database, and `VAULT_PORT`.

The demo firm is **Northline Ledger**. The four clients are fictional: **ร้านกาแฟบ้านสวน** (a Thai café, Nok), **Paypers Studio** (Ploy), **Harbor Bakehouse**, and **Lumen Clinic**. Nothing in the sample files is a real person or a real business.

## Run it

On a Mac with Docker Desktop running:

```bash
make up
```

The first run copies `.env.example` to `.env`, builds the images (a few minutes, for the Rust API), starts Postgres, the API, and the web app, and waits until they answer. Then it prints where to go:

```
  Faem is running.

  App             http://localhost:8080/
  Sales demo      http://localhost:8080/#/baansuan/inbox   the Thai café's monthly pile, 9 Thai files
  Demo start      http://localhost:8080/#/studio/inbox   Paypers Studio's unsorted pile
  Rules           http://localhost:8080/#/rules
  Pitch deck      http://localhost:8080/pitch/   the Faem sales pitch (Thai); arrow keys move, N shows speaker notes
  Landing page    http://localhost:8080/landing/   the pilot sign-up page for accounting offices (Thai)
  API health      http://localhost:8080/api/health

  AI sorting      off, so rules and keywords sort (add JEV_API_KEY to .env to turn it on)
```

The API log follows below the links. **Ctrl+C stops everything and removes the containers, the network, and the database and upload volumes**, then checks that nothing is left. The next `make up` starts from the seeded demo again, with Paypers Studio's pile unsorted. Built images stay, so the second start takes seconds.

| Command | What it does |
|---|---|
| `make up` | Build, start, print the links, follow the API log. Ctrl+C cleans up. |
| `make down` | Remove a stack started some other way (for example `docker compose up -d`), volumes included. |
| `make clean` | Everything `make down` removes, plus the images this project built. |
| `make test` | Backend tests. No database and no network. |
| `VAULT_PORT=8090 make up` | Use another port when 8080 is taken. |

Put the Jev key in `.env` for live classification. The demo still files every sample when the key is missing or the API is down.

### The demo, in order

The sales demo, in two minutes, is on the deck's appendix slide: open **ร้านกาแฟบ้านสวน**, press **Sort 9 files** (7 file themselves, 2 wait to be checked), move the milk receipt to Expenses and accept the rule.

The longer walk-through uses Paypers Studio:

1. Open the **Demo start** link. Paypers Studio's eleven files sit in the inbox as a loose pile. They are already searchable; nothing is filed yet.
2. Press **Sort 11 files**. Each paper leaves the pile as it is filed and the folder counts tick up. Staples goes to Expenses because a rule says so, even though the page is a store receipt. The W-2 and the payroll register go by rule too. The coffee photo goes to Jev when the key works.
3. The run ends with **Check 3 files**. It opens the first unsure file and asks one question: does it belong here? Press **Yes, keep it** or pick another folder, and Faem moves on to the next one by itself. After the last one it says so, and the inbox reads **All caught up**.
4. One of the three is the coffee photo. A shop receipt can belong in Receipts or Expenses depending on the firm's habit, so Faem asks (**Keep in Receipts** or **Move to Expenses**, side by side) until a rule decides. Move it to Expenses and Faem offers **Always file Bluebottle Coffee in Expenses?** One click makes it a rule for this client (or for every client), and the rule can be undone right there; you never had to open the Rules page.
5. Open **Rules** to see it written as a sentence beside the firm's other rules. **Re-run rules** moves files already filed.
6. **Reset the demo pile** (under the folders) runs the demo again without a restart.

Harbor Bakehouse and Lumen Clinic boot already sorted, so a search for Sysco is not an empty state.

### Develop without Docker

With Postgres 16 at `postgres://vault:vault@127.0.0.1:5432/vault` (or `DATABASE_URL` set), start the API in one terminal:

```bash
cd backend && SAMPLES_DIR=../samples cargo run
```

and the web app in another. It is at <http://localhost:5173> and proxies `/api` to port 3000:

```bash
cd frontend && npm ci && npm run dev
```

## What you can do

- Drop files anywhere on a client's page, or press **Add files**. Up to 25 at a time, 12 MB each. They land in that client's **inbox** and wait. Text is read on arrival (PDF text, text files, and the cells of `.xlsx` spreadsheets), so the inbox is searchable and the file panel can show what Faem read from a spreadsheet. Other types are stored and filed from the filename. Programs (`.exe` and the like) and compressed folders (`.zip`, which should be unzipped first) are refused with a reason, and so is a file that is not what its name says (a "PDF" that is not a readable PDF), with a note to ask the client for a new copy. A file the client already sent is reported instead of added twice, with **Open it**, and a file that is already in another client is added but flagged, with **Delete it here** in the message.
- **Sort** files everything in the inbox, one at a time, and shows each one as it lands.
- **All folders** shows the result as folders: each one with its count, its first few files, and how many need review. Open one to see its files.
- Folders, per client: Income, Expenses, Payroll, Bank Statements, Tax Forms, Invoices, Receipts, Other. Plus **To check** for anything filed without confidence.
- Rules on the vendor, the file name, or the text (`contains`, or a regular expression with `matches the pattern`). Higher priority wins. A hit files the document and Jev is not called. A rule can also list its files in the sidebar, under **Files by rule**.
- Search one client's files, inbox included. Every word has to appear somewhere: file name, vendor, folder name, or the text. When nothing matches exactly, a typo falls back to close matches, and the page says so. Numbers stay exact. Matches in other clients are listed with their amount and open in that client.
- Open a file to see why it is where it is, in one sentence. Change its folder and it moves at once. Undo (or Ctrl+Z) puts it back exactly as it was, review flag included. **History** lists every file moved or checked by hand, newest first, with where it came from and **Put back**. While the file panel is open, what a keep or move did is said inside the panel, with Undo, so nothing covers its buttons; the browser's Back button closes the panel. Send it back to the inbox, or delete it after a confirmation.
- **Check** walks through the unsure files one at a time, in list order: keep each one with one click, move it, or skip it for now, and the next one opens by itself. Each row in **To check** also has its own Keep button.
- Move a file whose vendor is known and Faem offers to make it a rule, so the same vendor goes to the same folder next time.
- Every screen shows one next step when there is one: sort what is waiting, then review what is unsure.
- Folder tiles show each file's vendor and amount, and mark files a rule filed.
- Opening the app without a link returns to the page used last on that device. On a new device it opens a client with files waiting, else the client worked on most recently.
- A manual move sticks; **Re-run rules** will not overwrite it, and says which matching files it left alone. A file you only kept ("yes, it belongs here") does follow a newer rule.
- Confidence is shown as Sure, Fairly sure, or Unsure with the percentage. Under 0.72, or a low "does this fit one folder?" score paired with confidence under 0.90, the file is marked To check. A file you moved says "Set by you" instead.
- The address bar follows the page (`#/studio/folder/receipts`), so back, reload, and links work.

## Architecture

```
browser :8080  →  nginx (web)      /pitch/  →  pitch/ (read-only mount)
                                   /landing/  →  landing/ (read-only mount)
                    /api  →  Rust / axum :3000  →  Postgres 16
                                      ↘  Jev  POST /v1/systemone
                                      ↘  files on a Docker volume
```

A file is in one of two states. **Waiting** (`folder_slug = 'inbox'`, classifier `pending`) after an upload or on first boot. **Filed** after a sort or a manual move. `POST /api/clients/:id/sort` streams each filed document as a server-sent event. A sort claims each file before classifying it, so two sorts at once never file the same document twice, and a crash hands claimed files back to the inbox on the next boot.

Classification, in order:

1. **Rules.** Preparer patterns. Deterministic. Tested without a network.
2. **Jev** (`jev-latest` on `https://api.typesafe.ai/v1/systemone`) when no rule matches and `JEV_API_KEY` is set. One request asks a Choice for the folder, a Noul for whether a single folder fits, and Choices that pick the vendor, the total, and the document date from spans a regex already found. Code copies the chosen span and parses it. Jev does not invent the amount. PNG and JPEG pages are attached with the `TypeSafe-Danger-Zone-Images: true` header, resized into Jev's pixel limits. TypeSafe still marks images as not production-ready.
3. **Keywords.** If the key is missing, the call fails, or the answer is unusable, phrase matching files the document so the demo still completes.

The seed path does not call Jev, so a cold start does not depend on the network. Sorting the inbox does.

Text comes from the PDF text layer, from plain text and CSV, and from a `vault-text` PNG chunk on the generated samples. A photo with none of those is classified from its filename and, when Jev accepts the pixels, from the image.

## Decisions

- **Inbox first.** The pile exists on screen before anything is filed, and nothing is filed until someone presses Sort. That is the moment the pitch is about, so the app shows it instead of hiding it in a folder on disk. See [docs/ux-review.md](docs/ux-review.md) for the audit behind the redesign.
- **English only.** The sample documents and the app are English; the landing page is Thai. Reading Thai documents is the first thing the pilot has to prove.
- **No accounts.** The laptop is the trust boundary. Do not put this on an open network.
- **Eight folders**, split so an invoice (asks to be paid) is not a receipt (already paid), and Expenses is where a firm rule can send a receipt it does not want left in Receipts. Staples is that example.
- **Rules beat the model on purpose.** Skipping the API call is the feature, not a shortcut. Every file says which rule moved it.
- **Plain words on screen.** The API's classifier names (`rule`, `jev`, `keyword`, `manual`, `pending`) become "Rule", "AI", "Keywords", "You", and "Not sorted yet". Labels live in `frontend/src/labels.ts`.
- **Astryx for the controls, Faem for the look.** Components are Astryx (`@astryxdesign/core` 0.7.17). The Faem look is an Astryx theme made with the theme editor (`frontend/themes/faem`): coral ink `#B83A29` accent, Anuphan, rounded corners, light only. The app uses theme tokens, not hex values. Change the theme with `npx astryx experimental theme editor set faem …`. The brand itself (name, Muek, colours, type) is in [brand/](brand/README.md).
- **One piece of motion.** A paper leaving the pile as it is filed. It respects reduced motion.
- **Demo names** are fictional: ร้านกาแฟบ้านสวน and its suppliers, Paypers Studio (Ploy), Harbor Bakehouse, Lumen Clinic, and Mira Chen. No Acme, no John Doe.
- **Jev key** lives in gitignored `.env`. `.env.example` has a placeholder. Compose reads `.env`. A placeholder or a blank key turns Jev off.
- **Postgres** is the only database. Schema is `backend/migrations`, applied by the API on boot.

## Layout

| Path | What |
|---|---|
| `backend/` | Rust API, classifier, rules, tests |
| `frontend/` | Vite, React 19, Tailwind v4, Astryx |
| `frontend/themes/faem/` | The Faem Astryx theme, owned by the theme editor |
| `brand/` | Faem's name, Muek the octopus (`muek.svg`, `mark.svg`), colours and type |
| `samples/` | Generated PDFs, spreadsheets and one receipt image. `manifest.json` names the clients, the sorted library, the rules, and the piles: Paypers Studio's (`inbox/`) and the Thai café's (`piles/baansuan/`). Regenerate with `python3 scripts/generate_samples.py`; the Thai PDFs with `node scripts/generate_thai_samples.cjs` (Playwright and a Thai font) |
| `scripts/up.sh` | What `make up` runs |
| `docs/problem-solution-fit.md` | Is the pain real, what firms do today, what already exists, and the fit verdict, with sources and an interview script |
| `docs/market-research.md` | Earlier competitor and price notes (see the correction at its top) |
| `docs/ux-review.md` | The usability audit and what changed |
| `landing/` | The Faem landing page for Thai accounting offices, served at `/landing/`: one page, Muek, and an email box on the first screen and at the end. Emails go to `POST /api/signups` and into the `signups` table. Read them with `docker compose exec db psql -U vault -c "select email, source, created_at from signups"` while `make up` runs; Ctrl+C deletes the database, so copy them out first. |
| `pitch/index.html` | The Faem sales pitch for Thai accounting offices, also served at `/pitch/`: the monthly pile, why it is heavy, what Faem does, the live demo, Thai documents, rules, and the pilot ask. Arrow keys move, N shows notes, F is full screen, print for a PDF. The earlier internal research deck is in git history; its findings are in `docs/problem-solution-fit.md`. |

## Tests

`make test` runs 39 tests: rule priority, a rule outranking a confident Jev answer, keyword folders, money and date parsing, filename patterns, client-scoped rules, a broken regular expression, reading a PDF text layer, the inbox state, which file types may open in the browser, which files are programs, archives or damaged, which emails the landing page accepts, reading a spreadsheet's cells, Thai documents (folders, baht, Buddhist-era dates, Thai PDF glyphs), why a shop receipt asks, what a file without words says, and that the shipped sample manifest parses and names a real pile. It does not call Jev and does not need Postgres.

## Open issues

- No login, no audit log beyond the classifier label, no multi-firm tenancy.
- Uploaded HTML, SVG, and other types a browser could run download instead of opening; only PDFs, images, and plain text open in the tab.
- No publish to Xero, QuickBooks, or Google Drive.
- No true OCR for an arbitrary phone photo beyond what Jev can see, and TypeSafe still calls image input a prototype.
- Vendor and total extraction only chooses among regex spans (or a vendor already stored). A photo with no text layer can file correctly and still have a blank vendor.
- Re-run rules does not re-ask Jev. It only re-runs rules, and it leaves hand-moved files alone.
- English documents only.
- The web bundle is one large JavaScript file. Fine for a local pitch, not a public launch.
