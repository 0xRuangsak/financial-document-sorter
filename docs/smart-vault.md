# Clerkbox as a smart vault

Positioning and v1 scope, as of 2 December 2026. The pitch deck (`pitch/`) and the landing page (`landing/`) follow this note.

## Positioning

**Drop the pile. Share the vault.**

Clerkbox is a smart vault for 1 to 10 person tax and bookkeeping practices in the US, UK, Canada and Australia (English only). It turns a client's pile of PDFs and phone photos into structured records and folders the firm can share like a Google Drive folder. Sharing serves the client first: one revocable link, no client account.

Next to the incumbents, stated factually:

- **SmartVault** is a document warehouse. Its AI request list, SmartRequestAI, is an add-on ($15 per return), and its accounting plans have a two-user minimum.
- **TaxDome** is a full practice-management suite (CRM, portal, workflow, billing).
- **Clerkbox** is the smart vault next to the tax software you already use. Organize, checklist and client shares come with every plan.
- Dext and Hubdoc are capture tools; Sortio is a general file organizer; Kempt has no public product page we could find (Dec 2026); the venture-backed and YC players moved to full return preparation. Sources: [competitors-2026.md](competitors-2026.md).

## v1 scope

1. **Organize.** Rules run first, AI second. Each document becomes a record: type, client, tax year or period, payer/employer/institution, key amounts and dates when present, account last-4 when present, original name, auto-name (for example `2025_W2_LakeviewCreativeAgency.pdf`), folder, reason and confidence. Structure: Client, Tax year, then 8 folders (Income, Expenses, Payroll, Bank Statements, Tax Forms, Invoices, Receipts, Other). Overrides stick. One rule files and searches.
2. **Checklist.** A request-list template compared with what has arrived. Each item is Received, Needs review or Missing. The client sees the same list on the share.
3. **Share.** One magic link per client: upload, see what is still missing, download files the firm marked ready. Revocable. A client may forward a ready file to a lender; no third audience is built.

**Out of scope, never claimed:** e-signatures, SMS, payments, a native app, export to tax software, lender or auditor rooms.

## Pricing

Numbers unchanged. Every plan includes organize, checklist and client shares. Checkout is not open.

| Plan | Price | Who |
|---|---|---|
| Season Pass | $79 one time | One preparer, one tax season (60 days) |
| Solo | $19 / month | One preparer |
| Practice | $49 / month | Up to 5 people |
| Firm | $129 / month | Up to 10 people |

## Claims policy

No customers, testimonials, accuracy percentages, SOC 2, FTC or IRS Pub 4557 claims, and no "private", "local" or "on-device". The AI classifier is a cloud API. Before checkout opens we will publish where files are stored and how they are processed; until then, nobody should upload real client documents.

## Demo world (fictional)

Firm: Fernhill Tax & Bookkeeping. Demo client: Ortiz Design Studio LLC (US, USD, tax year 2025, preparer Dana) with a 13-file pile. Other clients: Bramble & Rye Bakery Ltd (UK), North Pine Plumbing Inc. (CA), Saltwater Physio Pty Ltd (AU).

After sorting, the Ortiz checklist has seven items Received or Needs review (receipts photo `IMG_4471.jpg`, `mileage_log_2025.xlsx`) and two Missing: the 1099-INT and the photo ID. Ready for the client: `Engagement letter 2025 - Fernhill Tax & Bookkeeping.pdf`.

Demo script: sort 13 → To check → records with auto-names → checklist shows 1099-INT and Photo ID missing → Share with client → client view (upload, missing list, engagement letter ready) → revoke.
