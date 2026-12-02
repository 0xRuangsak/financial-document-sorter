# UX research: patterns for Clerkbox

Researched 2026-12-02. Sources are vendor help centers and docs where we could read them. "Search summary" means the claim came from search-result snippets of the linked page and we could not load the page in full. "Unverified" means we found no primary page.

## 1. Onboarding and empty states

- Canopy Smart Intake builds a checklist of documents for each client, and marks a request complete when a matching upload arrives. The first screen is a list of what is still missing, not an empty folder. ([CPA Practice Advisor, Sep 2025](https://www.cpapracticeadvisor.com/2025/09/16/canopy-smart-intake-expands-to-include-ai-document-request-lists/169021/), search summary)
- SmartVault's SmartRequestAI builds the request list from last year's return and routes uploads into client folders. It costs $15 per return. ([SmartVault pricing](https://www.smartvault.com/pricing/))
- Superhuman's onboarding teaches a few keyboard keys first (for example E for Done) and treats Inbox Zero as the finish line. ([Superhuman: Achieve Inbox Zero](https://help.superhuman.com/hc/en-us/articles/45295217605523-Achieve-Inbox-Zero), search summary)
- Unverified: we found no primary source on how Linear or Ramp design their empty states.

**Clerkbox adopts:**
- An empty client shows the 8 target folders as labelled drop zones, and offers a sample pile (the 13-file Ortiz Design Studio demo) so the first sort happens in under a minute.
- The first-run checklist reads: upload, review 5 docs, write 1 rule, export. Each step ticks itself off.
- The end state "Pile sorted, 0 to review" gets its own celebratory empty state, like Inbox Zero.

## 2. Bulk upload

- Dext accepts multiple files by multi-select or drag and drop, and ZIPs up to 100MB. It splits a multi-document PDF into separate items, which can take up to an hour. Image and PDF files are capped at 6MB. ([Dext: upload documents](https://help.dext.com/en/s/article/how-to-upload-costs-sales-documents), [file types](https://help.dext.com/en/articles/416681-what-file-types-can-i-upload-to-dext), search summary)
- Dext also offers a "Multiple" camera mode for phone photos, and email-in that splits each attachment page into an item. ([Dext: add multiple items](https://help.dext.com/en/articles/105786-how-to-add-multiple-items-to-dext), search summary)
- Ramp says most receipts match within seconds, while image-only or PDF-only email can take minutes because it needs OCR. Telling users the expected wait sets their expectations. ([Ramp: troubleshooting receipt matching](https://support.ramp.com/troubleshooting-transaction-receipt-matching), search summary)

**Clerkbox adopts:**
- One drop target accepts files, folders and ZIPs. Each file gets a row that streams through "Uploading > Reading > Filed to **Expenses** (rule: Utilities)".
- A multi-page PDF scan is split, and the user sees "1 PDF > 14 documents" before anything is filed.
- The progress header counts Filed, Needs review and Failed. Failed rows give a reason, such as "too large" or "password-protected".
- Phone-photo upload uses a QR code handoff. Photos are de-skewed, and a blurry photo is flagged at upload rather than at review.

## 3. Review queue / triage

- Linear Triage uses single keys: `1` accepts, `2` declines, `3` or `MM` marks a duplicate, `H` snoozes, and `G T` opens Triage. ([Linear docs: Triage](https://linear.app/docs/triage))
- Superhuman: `E` marks a conversation Done and `Shift+E` undoes it. J and K move between conversations. ([Superhuman shortcuts](https://help.superhuman.com/hc/en-us/articles/45191759067411-Speed-Up-With-Shortcuts), search summary. The K binding is unverified on a primary page.)
- Hubdoc sends new documents to a Review tab unless the supplier is set to auto-sync. Detected credit notes always stay for manual review. ([Hubdoc: configure by supplier](https://support.hubdoc.com/hc/en-us/articles/16568850613261), [Xero blog: credit note detection](https://blog.xero.com/product-updates/hubdoc-credit-note-detection/), search summary)
- Dext "cost item exceptions" keep certain document types, such as supplier statements, in the inbox even when the supplier auto-publishes. ([Dext: auto-publish](https://help.dext.com/en/articles/415327-automatically-publishing-your-items), search summary)

**Clerkbox adopts:**
- The review queue holds only low-confidence documents, unmatched documents and those whose rules conflict. Everything else is already filed.
- Keyboard: `J`/`K` move between docs, `E` accepts the suggested folder, `1`-`8` file to a folder, `R` creates a rule from the doc, `Z` undoes, `?` shows the keys.
- Split views by reason ("Low confidence", "No rule", "Conflict", "Possible duplicate") work like Superhuman splits, with Tab to switch.
- Some types never auto-file: W-2 corrections, amended forms, anything password-protected. These "always review" types are configurable.

## 4. Confidence and explanations

- Mercury puts a sparkles icon next to a GL code when a categorization rule set it. Users can turn AI categorization off, and then only their own rules run. ([Mercury: categorizing transactions](https://support.mercury.com/hc/en-us/articles/46276468689300-Categorizing-transactions), search summary)
- Linear Triage Intelligence explains a suggestion when you hover over it or open the overflow menu. Each property type can be set to show, hide or auto-apply its suggestions. ([Linear docs: Triage Intelligence](https://linear.app/docs/triage-intelligence))
- Ramp labels a receipt "Auto-verified" when the amount matches and either the date or the merchant matches. The matching criteria are stated in plain terms. ([Ramp: receipt verification](https://support.ramp.com/receipt-verification), search summary)
- TaxDome AI renames files (for example "2024 W-2 Being Inc. - John Smith.pdf") and tags categories. The launch article mentions no confidence score, review step or override. ([CPA Practice Advisor, Aug 2024](https://www.cpapracticeadvisor.com/2024/08/06/taxdome-launches-industry-first-ai-system-to-transform-client-document-management-in-time-for-tax-season/108759/)) That gap is an opening for Clerkbox.

**Clerkbox adopts:**
- Each document carries a "why" line: either "Rule: *Payroll - Gusto PDFs* matched `employer=Gusto`" or "AI: looks like a 1099-NEC (payer TIN, box 1)".
- Confidence shows as 3 bands (High, Check, Low) with the % on hover. Rule matches always show "Rule" rather than a %.
- A per-practice toggle reads "AI suggestions: auto-file / suggest only / off", following Mercury and Linear.
- An icon tells rule-filed documents (ruler) apart from AI-filed ones (sparkle) at a glance.

## 5. Rules builder

- Dext rules follow a fixed order: AI Assist guidance, then user rules, payment-method rules, supplier rules, and account defaults last. Most rules apply only to new items. "Apply to all inbox items" applies coding rules to existing items. ([Dext: rules and automation](https://help.dext.com/en/s/article/rules-and-automation-in-dext))
- Mercury rules generally apply only to transactions that arrive after the rule is created, and are managed under Accounting > gear icon. ([Mercury help](https://support.mercury.com/hc/en-us/articles/46276468689300-Categorizing-transactions), search summary)
- Linear triage rules run top to bottom, and the UI shows conflicts between rules. ([Linear docs: Triage](https://linear.app/docs/triage))
- Hubdoc users complain that auto-sync is hard to switch off, and one Trustpilot reviewer reports wrong auto-publishes. This is a single anecdote, but it shows what it costs when rules can't be inspected. ([Xero product ideas](https://productideas.xero.com/forums/967130-contacts-documents/suggestions/50254548-hubdoc-disable-auto-sync-in-hubdoc-for-all-suppl), search summary)

**Clerkbox adopts:**
- Write a rule from a document: "Always file docs like this..." comes pre-filled from the document's fields.
- The builder shows a live count, "Matches 37 existing docs (12 currently elsewhere)", with a preview list before saving. Saving offers "Apply to existing" or "Only new uploads". This answers the forward-only limit of Dext and Mercury.
- Rules are an ordered list that can be dragged. Clerkbox shows conflicts inline, like Linear, and rules always beat AI.
- Every rule has a hit count, a "last matched" date, and an off switch. Nothing is hidden.

## 6. Search

- Gmail starts a filter from a search: you enter criteria, check the results, then click "Create filter". ([Gmail help: create rules to filter emails](https://support.google.com/mail/answer/6579))
- Superhuman: Done mail stays findable through search, so archiving loses nothing. ([Superhuman: Achieve Inbox Zero](https://help.superhuman.com/hc/en-us/articles/45295217605523-Achieve-Inbox-Zero), search summary)
- Karbon has a global-search keyboard shortcut, and a third-party Chrome extension (Karboard) adds Gmail-style keys. ([Karbon shortcuts](https://intercom.help/karbon/en/articles/1524592-keyboard-shortcuts-in-karbon), search summary)

**Clerkbox adopts:**
- Search and rules use the same query language, such as `type:1099 payer:"Vanguard" year:2025`. A "Save as rule" button sits on every search result.
- `/` or `Cmd+K` opens search across all clients, with facets for folder, type, year, client and "filed by".

## Patterns we adopt (summary)

1. Every document shows where it went, why (the rule name or an AI reason), and a confidence band, with the % on hover.
2. Rules always beat AI, and a ruler or sparkle icon shows which one filed the document.
3. The review queue holds only documents that need a human. Everything else is filed, with an undo.
4. Review keys: `J`/`K` to move, `E` to accept, `1`-`8` to pick a folder, `R` to make a rule, `Z` to undo, `?` for help.
5. Review splits by reason: Low confidence, No rule, Conflict, Duplicate.
6. Configurable "always review" document types, in the style of Dext cost item exceptions and Hubdoc credit notes.
7. The rule builder previews a live count of matching documents before saving, and offers "apply to existing".
8. One query language for search and rules, plus a "Save search as rule" button, like Gmail's filter from search.
9. Write a rule from a document, with conditions pre-filled from its fields.
10. An ordered rule list with conflict warnings, a hit count per rule, last-matched dates and an off switch.
11. Upload progress streams per file and shows the landing folder: "Filed to Expenses (rule: Utilities)".
12. Multi-document PDFs are split, with a confirmation of the split, before filing.
13. A practice-level AI setting: auto-file, suggest only, or off.
14. The empty state shows the 8 folder drop zones and a sample pile. A "0 to review" finish line marks the end.
15. Upload shows realistic time expectations, as Ramp does ("OCR can take a minute for photos").
