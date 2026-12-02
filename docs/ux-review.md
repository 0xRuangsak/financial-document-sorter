# UX review: December 2026 redesign

Three complaints started this: the pitch was hard to read, the year-end pile did not exist in the app before it was sorted, and the app was confusing to use. This note records what was found and what changed, so the next pass can start from it.

## Method

Three published agent skills set the bar. Each was read in full and followed, not installed into the repo.

| Skill | Source | Used for |
|---|---|---|
| `frontend-design` | [anthropics/skills](https://github.com/anthropics/skills/tree/main/skills/frontend-design) (Apache-2.0) | A design plan before code, one bold element with everything around it quiet, copy written from the user's side, avoiding generic tells such as all-caps eyebrow labels and `A · B` meta strings |
| `ux-heuristics` | [wondelai/skills](https://github.com/wondelai/skills/tree/main/ux-heuristics) (MIT) | Krug's "don't make me think" and trunk test, Nielsen's ten heuristics, severity ratings |
| `presentation-pitch-deck` | [aaronvanston/skills-presentations](https://github.com/aaronvanston/skills-presentations/tree/main/skills/presentation-pitch-deck) | One idea per slide, full-sentence headlines, visuals before tables before bullets, cut ruthlessly |

The app was run against the seeded demo and screenshotted at 1440 and 390 pixels wide before and after. A browser script then walked the main flows (hand-file and undo, upload, sort, delete, back button, write a rule, re-run rules) and checked for console errors.

## What the audit found

Severity uses the 0 to 4 scale from the heuristics skill (4 blocks the task).

| # | Finding | Heuristic | Severity | Fix |
|---|---|---|---|---|
| 1 | The demo client's pile lived in a folder on disk. The screen said "Year-end pile holds 9 files" over an empty state, and still said it after sorting. | Visibility of system status | 4 | Files wait in an **inbox** shown as a pile; the status line follows the real state |
| 2 | "Rules" swapped the middle pane while the sidebar kept "All files" highlighted. No "you are here". | Trunk test, consistency | 3 | Documents and Rules are tabs; the sidebar only navigates, and the current item is marked |
| 3 | Jargon on every row: "Keyword fallback", "35% · keyword", "Jev connected", "Noul". | Match the real world | 3 | "Sorted by Rule / AI / Keywords / You", a one-sentence reason per file, "Sure / Fairly sure / Unsure" |
| 4 | Moving a file took a select and a separate Move button; Remove used a browser `confirm()`. | User control, efficiency | 2 | Changing the folder moves the file at once, with Undo; delete uses a proper confirmation |
| 5 | Notices stacked at the top and never went away. | Visibility of system status | 2 | Short messages that dismiss themselves, with an action where one helps (Undo) |
| 6 | Sorting finished with "Sorted 9 files" and nothing to do next, while two files needed review. | Recognition over recall | 2 | The run ends with "Review 2 files" |
| 7 | Saved searches were rules under another name, in a third sidebar list. | Consistency | 2 | Kept as views in the sidebar with the same "you are here" mark; the Rules page says a rule can double as one |
| 8 | Rule form asked for a "Pattern", a "Field", an "Operator", and a free-text priority. | Match the real world, error prevention | 2 | The form reads as a sentence ("Look at the vendor, match when it contains Staples, file it in Expenses") and validates inline |
| 9 | On a phone, every file sat below a full-screen sidebar. | Flexibility | 2 | Below the large breakpoint the sidebar becomes two pickers |
| 10 | No URL state: back left the app, reload lost the folder. | User control | 2 | The view lives in the hash, so back, reload, and links work |
| 11 | Colors were hex overrides on each control (`!bg-[#444fbf]`). | Consistency | 1 | A Paypers Astryx theme; the app uses tokens only |

## Second pass: fewer decisions

Walking the redesigned app as a first-time preparer still turned up four places that made people think.

| # | Finding | Heuristic | Severity | Fix |
|---|---|---|---|---|
| 12 | A flagged file that was already in the right folder could not be approved; the only way to clear the flag was to move it away and back. | User control | 3 | **Yes, keep it in Other** on every flagged file. The backend records it as confirmed, not moved |
| 13 | Reviewing meant open a file, close it, find the next one, open it. | Efficiency | 2 | **Review 2 files** opens the first file; keeping or moving it opens the next; the last one ends with "All flagged files are reviewed" |
| 14 | Teaching Vault ("Staples is always Expenses") needed the Rules page and a form. | Recognition over recall | 2 | After a hand move of a file with a known vendor: **Always file Bluebottle Coffee in Expenses?** One click makes the rule |
| 15 | Only the inbox said what to do next. | Visibility of system status | 2 | Every screen shows one next step: sort what is waiting, then review what is unsure, then **All caught up** |

## Usability rounds with fresh testers

After the redesign, the app and the deck went through repeated rounds. Each round a new agent, with no memory of earlier rounds, gets the same brief and rubric:

- **App:** eight preparer tasks (sort a pile, deal with unsure files, fix a vendor and make it stick, find an invoice amount, add a file twice, undo now and after a minute, repeat on a phone, read the first screen). Each issue gets a severity from 0 to 4. The score starts at 10 and loses about 2 for each major or blocking cause and about 1 for each minor one.
- **Deck:** a busy executive reads it in three minutes, then someone reads the forwarded PDF with notes. Scores out of 10 for readability, understandability, and persuasiveness.

Everything a round finds is fixed before the next round starts. The target was two rounds in a row with no issue of severity 2 or more and a score of at least 9.

| Round | App | Deck (read / understand / believe) | What it found, in short |
|---|---|---|---|
| 1 | 2 | 5 / 4 / 3 | App: duplicate uploads, one bad file sank a whole drop, "put the pile back" wiped work in one click, Undo gone after five seconds, search in the wrong client was a dead end, folder text written for the model. Deck: dense, US-centred, claims ahead of the evidence |
| 2 | 5 | 7 / 6 / 5 | App: two-word search found nothing, Receipts and Expenses looked arbitrary, the folder list opened upward and cut off, no Undo on the last review step and no history, a return visit opened the wrong client, no warning for a file already in another client, toasts covered the file panel, jargon. Deck: open on the Thai pile, show how it would work, an honest demo slide, a decision rule in the ask |
| 3 | 7 | 8 / 6 / 5 | App: a café receipt was filed as sure though Receipts or Expenses is the firm's call, a new device opened the wrong client, Add files vanished after a sort, the folder list still scrolled, a broken PDF was taken in silently, the rule offer defaulted to every client with no undo. Deck: forward references ("test 3", "AI off"), a US demo in a Thai pitch, a headline ahead of its evidence, the fit score above the research's, no size of the prize, backgrounds lost in the PDF |
| 4 | 6 | 6 / 6 / 5 | A new, harsher tester. App: Back did not close the file panel, a toast covered the next file's buttons on a phone, Undo was hard to find after ten seconds, "Delete it here" did not say whose copy, tiles named some files by vendor and some by file name, no Skip and review jumped out of order, a ZIP was taken in, five words for one state. Deck: round 3's additions made four slides 112 to 164 words long, the AI story contradicted itself, nothing on screen said who pays or what Paypers gains |
| 5 | 7 | 7 / 6 / 5 | App: Re-run rules skipped a file the preparer had only kept, without saying so (rated 3); the rule offer appeared only after a move, not after a keep; the receipt question leaned on "Yes, keep it"; spreadsheets had no preview. Deck: the LINE mock-up did not show which documents Paypers already files, "what Paypers files" changed between slides, no answer to "why not extend Paypers' reader", the demo read as proof of accuracy |

Round 2 fixes in the app: each search word is matched on its own (file name, vendor, folder, text), typos fall back to close matches that say so (Postgres `pg_trgm`), and a hit in another client opens that file. Folder tiles say what each folder holds and mark files a rule filed. The folder list opens below its box. The last review step keeps Undo, Ctrl+Z undoes the last keep or move, and **Your changes** lists everything done by hand. Needs review rows have their own Keep button. A return visit opens the client used last. A file already in another client is flagged with **Delete it here**, and programs are refused. Toasts sit bottom left, clear of the file panel. The header is one name and one line on what it does.

Round 3 fixes in the app: a shop receipt is flagged until a rule decides between Receipts and Expenses, and says so; the rule offer defaults to this client and can be undone; the app returns to the page used last, or on a new device to the client worked on last; Add files stays after a sort; the folder list fits without scrolling and is a sheet on a phone; a file that is not what its name says is refused with "ask the client for a new copy"; folder tiles show vendor and amount; Your changes says where each file came from, with Put back. In the deck: the free data check comes first in the ask, every unknown names its test, the fit score is the research's 3.2, the cost is stated (about 30 person-days), and the PDF prints its backgrounds.

Round 4 fixes in the app: Back closes the file panel; while the panel is open, a keep or move is reported inside it with Undo (and becomes a toast with Undo when the panel closes); review goes on in list order and has **Skip for now**; **History** (was "Your changes") is named in the first change's message, and Put back from it stays on the list; removing a copy names the client and says the other copy stays; tiles show the file name, then vendor and amount; ZIP files are refused with "unzip it first"; one word for the state, **to check**; a moved file says "Set by you"; amounts are plain; upload messages close when the client changes. In the deck: slides cut back to 45 to 90 words, one line on the AI, who pays and what Paypers gains on screen.

Round 5 fixes in the app: Re-run rules now moves a file the preparer only kept, leaves hand-moved files alone and names them; the rule offer appears after a keep as well as a move; a receipt asks **Receipts or Expenses?** with two equal buttons; Vault reads the cells of `.xlsx` files, so a spreadsheet is searchable, sortable by its words, and shown in the file panel (the sample spreadsheet is now a real workbook); a client shows both "to sort" and "to check"; the client list counts down during a sort; upload results show one line per file and close when the page changes; the other client's copy is named by its own file name. In the deck: the LINE mock-up tags what Paypers files today and what Vault would; one definition of what Paypers files; slide 8 says Vault extends Paypers' reader; the demo is labeled as workflow, not accuracy; printed pages are numbered.

### Where five rounds ended

The stopping rule was two rounds in a row with no issue of severity 2 or more and a score of at least 9. **No round reached it.** The app went from 2 to 7 and the deck from 5 / 4 / 3 to 7 / 6 / 5. Every finding of every round was fixed and covered by a browser check (158 in all), but each fresh tester found new things, and round 4's tester scored lower than round 3's. The deck's persuasiveness stayed at 5 in every round after the first: the readers kept saying the same thing, that the pain in Thailand is unmeasured and the demo is not Thai. That is not a writing problem. Only the tests in the ask (Paypers' own numbers, eight interviews, 200 Thai documents) can move it.

## The pitch

The old deck put two or three paragraphs on most of its 12 slides and a four-column price table in the middle. The new deck keeps 12 slides, each with one sentence as the headline and one visual or three short lines. Every fact that left a slide moved into its speaker notes (N), so the deck still works when it is forwarded. The pile on slide 2 and the before and after on slide 6 are drawn the same way as the app's inbox.

## Checked, and what is left

- `cargo test`: 31 pass. `tsc` and `vite build` pass. `npx astryx doctor --built frontend`: no failures. It still warns about Tailwind classes, which this project uses on purpose for layout, with token-backed values only.
- `make up` was run against the real compose file: every printed link answers, a sort streams through nginx, and Ctrl+C (also pressed twice and three times) leaves no container, volume, or network behind.
- A second, independent review of the diff found seven bugs (among them Undo clearing the review flag, a sent-back file vanishing from the pile, `make up` exiting 0 after a failure, and uploads served inline on the app's origin). All are fixed and covered by the browser checks or a test.
- The second pass is covered by its own browser script (13 checks: the guided review, confirm, the rule offer, the next step, All caught up), and the earlier scripts still pass.
- Open: the PDF preview depends on the browser's built-in viewer. The JavaScript bundle is still one large file.
