# Clerkbox brand

Clerkbox turns a client's year-end pile of documents into client-ready folders for tax preparers and small bookkeeping and tax practices (1 to 10 people) in the US, UK, Canada and Australia.

**Headline:** Drop the pile. Get client-ready folders.

## Name

Write it **Clerkbox** in sentences and **clerkbox** in the wordmark. The AI that helps with filing is **Jev**; say "AI" on marketing pages and "Jev" only where a preparer needs to know which model answered.

## Logo

| File | What | Use |
|---|---|---|
| `mark.svg` | A client's paper dropping into an open tray, on a teal tile. 120 × 120. | App header, favicon, app icon, social avatar |
| `wordmark.svg` | Mark plus `clerkbox` (Inter Bold, "box" in teal). 420 × 120. | Site header, deck title slide, documents |
| `favicon.svg` | Same as `mark.svg`. | Browser tab |

Rules: keep the mark flat (no gradients, outlines or shadows). Minimum size 16 px. Leave clear space of a quarter of the mark's width on every side. On a dark ground, use the mark as is; set the wordmark text in white with "box" in Teal 300.

Copies live in `frontend/public/`, `site/`, `landing/img/` and `pitch/img/`. Change a file here first, then copy it.

## Colour

| Token | Hex | Job | Contrast |
|---|---|---|---|
| Ink | `#0B1F33` | Text, dark surfaces | 16.4:1 on white |
| Slate | `#4B5B6B` | Secondary text | 7.0:1 on white |
| Teal | `#0F766E` | Brand, primary buttons, links, focus | 5.5:1 on white |
| Teal 700 | `#115E59` | Hover/pressed | 7.6:1 on white |
| Teal 50 | `#E7F5F2` | Selected rows, quiet panels | — |
| Teal 300 | `#5EEAD4` | Accents on Ink | 10.9:1 on Ink |
| Manila | `#F2B544` | Folders, the paper in the mark (never text) | — |
| Paper | `#F7F7F4` | Page background | — |
| Line | `#E2E5E9` | Borders, dividers | — |

Confidence uses three bands, always with a word and a number, never colour alone:

| Band | Threshold | Colour |
|---|---|---|
| Sure | ≥ 90% | Green `#15803D` |
| Likely | 72–89% | Amber `#B45309` |
| Check | < 72% or flagged | Red `#B91C1C` |

## Type

- **Inter** (Google Fonts, variable) for everything: UI, marketing, deck. Headlines 700 with −2% tracking; body 400/500.
- Figures use tabular numbers (`font-variant-numeric: tabular-nums`) in tables and amounts.
- **JetBrains Mono** only for rule patterns and file names in code-like contexts.

## Tone of voice

Clerkbox talks like a careful senior bookkeeper: plain, specific, calm.

- **Say what happened and why.** "Filed in Tax Forms by your rule *W-2 by filename*." not "Smart AI magic!"
- **Numbers over adjectives.** "3 files need a look" beats "a few files may require attention".
- **The preparer is in charge.** Rules beat the AI; every override sticks. We say "your rules", "you moved it".
- **No hype or unmeasured claims.** No accuracy percentages we have not measured, no customer counts we do not have, no "private" or "local" promises.
- **Global English.** Write "tax forms", "bank statements", "payroll". Use the country's own form names (W-2, 1099-NEC, P60, T4, PAYG summary) and its currency and date format.
- **Short.** One idea per sentence. Buttons are verbs: "Sort 12 files", "Keep in Receipts", "Make it a rule".
