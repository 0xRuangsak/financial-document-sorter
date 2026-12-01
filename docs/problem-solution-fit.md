# Problem–solution fit: the year-end pile

Research for the internal Vault pitch, checked 1 December 2026. Every link below was opened or searched on that date unless the row says otherwise. "Primary" means the organisation that ran the survey, owns the product, or wrote the post. "Secondary" means someone reporting it. Vendor-run surveys are primary but self-interested, and the strength column reflects that. This note fills the gap in [market-research.md](market-research.md), which lists competitors and prices but not evidence of the pain.

## 1. Verdict

**The pain is real, but Vault as built does not have problem–solution fit yet, and in the US the sort step is no longer an open gap.** Repeated surveys show that client documents are the top workflow problem for small accounting and tax firms: 65.2% of 367 firm owners named it first ([Financial Cents 2024](https://landingpage.financial-cents.com/hubfs/2024%20Report%20-%20State%20of%20Accounting%20Workflow%20Automation.pdf)). Most of that measured pain, though, is *getting* the documents (chasing clients, waiting, missing items), not *sorting* them once they arrive. The sorting and renaming pain is real but evidenced only by practitioner anecdotes and vendor time-saved claims, such as 20 to 50 minutes per client ([Canopy, via CPA Practice Advisor](https://www.cpapracticeadvisor.com/?p=193085)). In the US the sort step is already a bundled feature. By late 2026, AI that names, tags, or files client uploads into folders has shipped in TaxDome (first, in August 2024), Canopy, Liscio, SmartVault, TaxCaddy, Karbon with StanfordTax, CCH Axcess, and (since 25 September 2026) Financial Cents, on every plan. Older scan-and-organize services (SurePrep 1040SCAN, GruntWorx) already turn a scanned pile into a bookmarked workpaper binder.

The only segment where fit is plausible is **Thai small accounting offices (สำนักงานบัญชี) serving micro-SMEs that send mixed documents over LINE**, reached through Paypers' existing firm channel. The supporting facts:

- 89,130 registered bookkeepers serve 967,210 juristic persons.
- Only 22,259 operators use e-Tax Invoice, so most source documents are still paper or photos.
- Year-end close runs January to May.

But this segment's pain is thinly evidenced: I found no quantified Thai survey. The cadence there is monthly (VAT and withholding returns), not a once-a-year pile. Paypers' own firm product already classifies receipts and files them into Drive folders per company. And Vault is English-only with US forms (W-2) in the demo.

**Confidence:** medium that the pain exists, low that Vault is the right answer for it.

**Unproven:**

- How many hours Thai offices spend sorting, as opposed to chasing.
- Whether a year-end pile forms at all for clients already on LINE or Paypers.
- Classification accuracy on Thai documents.
- Willingness to pay on top of what Paypers already charges.

## 2. Pain evidence

Strength: **strong** means a primary survey with a stated sample that directly measures the claim. **Medium** means a primary survey that measures something adjacent, or a reputable secondary report. **Weak** means an anecdote, a vendor claim, a hypothetical, or a figure I could not open at source.

### Firms (mostly US and North America)

| Claim | Number or quote | Source | Checked | Primary / secondary | Strength |
|---|---|---|---|---|---|
| Client documents are the top workflow problem | "Getting info and documents from clients carried the crown according to 65.2% of respondents"; "53.8% of last year's respondents indicated the same issue." 367 firm owners, mainly North America; 41.6% had 2–5 employees, 29% were solo, and 15.1% had 6–10. | [Financial Cents, State of Accounting Workflow Automation 2024 (PDF), p. 10](https://landingpage.financial-cents.com/hubfs/2024%20Report%20-%20State%20of%20Accounting%20Workflow%20Automation.pdf) | 1 Dec 2026 | Primary (vendor-run) | Strong for *collection* pain |
| Documents arrive slowly before any tooling | Before automation, 52.4% got documents "after several days" and 20.7% took "weeks/months". | Same PDF, p. 20 | 1 Dec 2026 | Primary (vendor-run) | Medium |
| Documents arrive scattered across channels | A respondent's verbatim answer: "Documents were sent via too many places, email, text, portal, etc." | Same PDF, p. 30 | 1 Dec 2026 | Primary (practitioner quote) | Medium |
| **Disconfirming:** organizing ranks below chasing | "Organizing client information & data so it can be easily looked up" appears only as a write-in under "Other". It is not a ranked choice. | Same PDF, p. 10 | 1 Dec 2026 | Primary | Medium (against Vault) |
| Missing documents are the main late-season problem | 56% of tax pros said their biggest wish is that clients "would send all remaining documents". 30% blamed missing income documents and 29% incomplete records. NATP poll, September 2026; 253 respondents per NATP's release (search snippet; the release itself refused fetch). | [CPA Practice Advisor, 7 Oct 2026](https://www.cpapracticeadvisor.com/2026/10/07/survey-of-tax-pros-shows-taxpayers-dont-understand-extensions/191207/); [NATP release](https://www.natptax.com/news-insights/press-center/9-in-10-tax-professionals-say-clients-commonly-misunderstand-tax-extensions/) (403) | 1 Dec 2026 | Secondary | Medium (collection, not sorting) |
| Time lost to moving information between tools | "Accountants report losing approximately 5 hours per week moving, re-entering, or reconciling information across tools." 725 US accounting professionals, May 2026. "Manual data cleanup was cited by 30% of respondents as the top barrier" to advisory work. "90% say fatigue and burnout have been a significant issue." The average firm uses 10 apps. | [Intuit 2026 Accountant Tech Survey (Firm of the Future, 23 Jun 2026)](https://www.firmofthefuture.com/news/accountant-tech-survey-2026/) | 1 Dec 2026 | Primary (vendor-run) | Medium (not sorting-specific) |
| Too much low-value work, and capacity is constrained | "50% of survey respondents say they are spending too much time on low-value, low-margin work". "40% of all respondents say their firm's capabilities are constrained or at risk because of talent issues" (51% at midsize firms). 600 respondents, Q1 2026. | [Thomson Reuters, 2026 State of Tax Professionals (PDF)](https://www.thomsonreuters.com/en-us/posts/wp-content/uploads/sites/20/2026/06/2026-State-of-Tax-Professionals-Report.pdf) | 1 Dec 2026 | Primary | Medium |
| Small firms are the least mature | "Among respondents form [sic] small firms, 54% still classify their firm as ad-hoc or reactive". Barriers to more automation: lack of time or resources 51%, cost 47%. | Same PDF, pp. 8–9 (PDF pages) | 1 Dec 2026 | Primary | Medium (supports the segment, and also the adoption risk) |
| Staffing pressure depends on firm size | PCPS Top Issues 2026 (629 respondents, 20 Apr–22 May 2026): hiring experienced staff is No. 1 for firms with 11–30 professionals, with workload and capacity No. 3. Solo and 2–10 person firms rank tax law complexity No. 1. | [AICPA & CIMA, 23 Jun 2026](https://www.aicpa-cima.com/news/article/aicpa-survey-cites-change-management-for-technology-and-ai-as-top-long-term-issue-facing-accounting-firms) | 1 Dec 2026 | Primary | Medium |
| Fewer graduates enter the pipeline | 55,152 accounting bachelor's and master's degrees in 2023–24, "down 6.6% from the prior year". | [Journal of Accountancy, 27 Oct 2025 (AICPA 2025 Trends)](https://www.journalofaccountancy.com/news/2025/oct/the-accounting-graduate-pipeline-where-do-things-stand/) | 1 Dec 2026 | Primary (AICPA's journal) | Medium (context) |
| Sorting can take longer than the return itself | "Downloading, organizing and getting rid of crap takes longer than preparing the tax return itself." (dascpa, 11 Mar 2023). Another preparer now bills a line for "Printing, converting and organizing documents" (rbynaker). | [Intuit ProSeries community](https://accountants.intuit.com/community/proseries-product-discussions-9/billing-opinion-62993) | 1 Dec 2026 | Primary (practitioner) | Weak–medium (anecdote, but verbatim and on point) |
| The pile is literal | "Client uploads over 900 one-page files." (dascpa, 6 Mar 2025). "I spent about a half hour to find that the only applicable tax documents were four W-2s." (IRonMaN) | [Intuit ProSeries community, "Digital grocery bag of receipts"](https://accountants.intuit.com/community/proseries-tax-discussions/discussion/digital-grocery-bag-of-receipts/00/322480) | 1 Dec 2026 | Primary (practitioner) | Weak–medium |
| Phone photos cost minutes each | "takes ten minutes to get it to print"; "not one of the W-2s are clear enough that you can actually enter the whole W-2 into the software." (IRonMaN, 5–6 Mar 2026) | [Intuit ProSeries community, "Reason 987 to terminate a client"](https://accountants.intuit.com/community/proseries-product-discussions-9/reason-987-to-terminate-a-client-71835) | 1 Dec 2026 | Primary (practitioner) | Weak |
| Hypothetical size of the sorting job | "Take a firm with 300 clients that each send about 20 documents each year. That's 6,000 files." At two minutes each, "That comes to 200 hours before any preparation begins." Written by Chris Farrell, CEO of Liscio, which sells file renaming. | [CPA Practice Advisor, 5 Oct 2026](https://www.cpapracticeadvisor.com/2026/10/05/manual-file-naming-is-slowing-down-your-firms-client-work/191057/) | 1 Dec 2026 | Secondary (vendor op-ed) | Weak (assumed, not measured) |
| Vendor-measured time saved by auto-filing | "According to Canopy, this saves firms 20 to 50 minutes per client." (Smart Intake recognizes, renames, and files uploads.) | [CPA Practice Advisor, 3 Nov 2026](https://www.cpapracticeadvisor.com/?p=193085) | 1 Dec 2026 | Secondary (vendor claim) | Weak–medium |
| A customer's time saved | "This integration alone will save about 20 minutes per return, in addition to the 30 minutes we already save with StanfordTax" (BNA CPAs & Advisors) | [Karbon release, 4 Dec 2025](https://karbonhq.com/resources/karbon-launches-smart-tax-organizers-and-binders-powered-by-stanfordtax/) | 1 Dec 2026 | Primary (vendor-published quote) | Weak–medium |
| Inconsistent hand-sorting costs review time | "One person in the office might manually bookmark the workpapers in one way, and another person in the office does it another way. So, when the reviewer is going through their review, it adds time" | [Thomson Reuters white paper, "Find your flow" (2022 PDF), p. 7](https://tax.thomsonreuters.com/content/dam/ewp-m/documents/tax/en/pdf/white-papers/find-your-flow-1040-tax-workflow-best-practices.pdf) | 1 Dec 2026 | Primary (vendor) | Medium (supports firm-written rules) |
| Firms adopt AI file naming once it is offered | 50.3 million documents uploaded and 11.2 million "organized using AI-powered naming tools" from 1 Feb 2025 to 31 Jan 2026. Adoption runs from over 40% of solo firms to about 65–70% of firms with 10 or more employees. Manual override rate 1.97%. | TaxDome press release, 31 Mar 2026, read only as a search snippet ([syndicated copy](https://lifestyle.q923radio.com/story/141573/taxdome-data-shows-ai-document-naming-adoption-climbs-to-nearly-70-among-larger-u-s-accounting-firms) refused fetch) | 1 Dec 2026 | Primary (vendor), unread at source | Medium (shows demand *and* commoditization) |
| Old survey: waiting beats processing | About 73% of 850 AICPA members named waiting on clients for documents as their top problem, against 45% for processing late additions. Copanion survey, about 2010. | Secondary only; [original article](https://theprogressiveaccountant.com/index.php/runningafirm/item/1108-solving-the-biggest-tax-prep-challenge?rCH=-2) now 404 | 1 Dec 2026 | Secondary | Weak (old) |

### Thailand

| Claim | Number or quote | Source | Checked | Primary / secondary | Strength |
|---|---|---|---|---|---|
| Accountant capacity | 82,780 ผู้ทำบัญชี (registered bookkeepers) in 2568 (2025), "ปัจจุบันมีจำนวนเพิ่มขึ้นเป็น 89,130 คน". 967,210 juristic persons on 31 Dec 2568. "มีนิติบุคคลเฉลี่ย 12 นิติบุคคลต่อผู้ทำบัญชี 1 คน" (the 12-to-1 ratio may refer to the top five provinces only). | [Commerce News Agency (Ministry of Commerce), 22 Aug 2569 (2026)](https://www.commercenewsagency.com/news/9674) | 1 Dec 2026 | Primary (ministry news agency) | Medium |
| The annual filing load | 907,151 juristic persons had to file FY2568 financial statements; 717,468 (79%) had filed when reported. | [Post Today, 27 Jun 2569 (2026)](https://www.posttoday.com/smart-sme/744581) | 1 Dec 2026 | Secondary (quoting DBD) | Medium |
| Source documents are rarely electronic | e-Tax Invoice & e-Receipt: 22,259 operators, covering 207,965 establishments. e-Withholding Tax: 20,240 users. Meanwhile e-Filing is 96.05% of all returns, so *filing* is digital while *source documents* mostly are not. | [Revenue Department press release ปชส. 21/2569, 11 Sep 2569 (2026) (PDF)](https://www.rd.go.th/fileadmin/user_upload/news/2569thai/news21_2569.pdf) | 1 Dec 2026 | Primary | Medium–strong |
| SMEs lean on accounting offices, and documents go missing | Cloud accounting adoption is "estimated at 50,000–70,000 companies, or 5–10% of juristic-entity SMEs". "Most SMEs set their own manual accounting system or outsource accounting services." Expert: "Previously, SMEs lost important documents and wasted time searching for missing documents for the accounting service company." | [Sastararuji et al., *J. Innovation & Entrepreneurship* 11:43 (2022)](https://doi.org/10.1186/s13731-022-00234-3) | 1 Dec 2026 | Primary (qualitative, 2022) | Weak–medium |
| LINE is the channel, full of photos | "twelve group chats, one per client, full of photographed receipts, half-readable bank slips". The recurring client message: "พี่ ส่งเอกสารเดือนนี้ให้แล้วนะคะ" | [Simplico blog, 28 Apr 2026](https://www.simplico.net/2026/04/28/the-accounting-software-your-firm-uses-is-built-for-your-clients-not-for-you/) | 1 Dec 2026 | Primary (vendor founder's blog) | Weak |
| Office staff are overloaded | A junior at a Thai office lists their job as "ตามเอกสาร ตรวจสอบและนำส่งภาษี ตามเงินลูกค้า ลงบันทึกเอกสารผ่านโปรแกรมบัญชี ปิดงบ" and says "รู้สึกเครียดและกังวลตลอดเวลา กับงานที่เร่งด่วนในเวลาจำกัดและมีจำนวนมาก". Per the summary, they handle more than 20 clients alone (undated). | [Pantip topic 40032949](https://pantip.com/topic/40032949) | 1 Dec 2026 | Primary (practitioner) | Weak |

**What the table says.** The strongest numbers measure *collection*: chasing, waiting, and missing items. Vault does not chase. The *sorting* pain has verbatim practitioner support and vendor time-saved figures, but no independent time study. I found none in any country.

## 3. What people do today

| Workaround | Evidence | Note for Vault |
|---|---|---|
| **Sort by hand and bill for it** | One preparer bills a separate line for "Printing, converting and organizing documents" and tracks the time "for opening their envelopes" ([Intuit community, 2023](https://accountants.intuit.com/community/proseries-product-discussions-9/billing-opinion-62993)). | Pain the firm can already pass on to the client blunts urgency. |
| **Rules for clients instead of tools** | "No cell phone pics." Clients scan and email, use a secure drop box, or mail ([The_AntiTax_Man, 5 Mar 2026](https://accountants.intuit.com/community/proseries-product-discussions-9/reason-987-to-terminate-a-client-71835)). | Some firms stop the pile at the door instead. |
| **Portals with request lists** | 39.9% of firms automate "Getting documents from clients" ([Financial Cents 2024, p. 13](https://landingpage.financial-cents.com/hubfs/2024%20Report%20-%20State%20of%20Accounting%20Workflow%20Automation.pdf)). SmartVault SmartRequestAI builds the list from the prior-year return, and "Every upload files into the right client folder as it arrives" ([SmartVault](https://www.smartvault.com/srai)). Canopy, TaxDome, Liscio, and Financial Cents all ship request lists. | **Labeled upload slots mean the pile never forms.** This is the biggest structural risk to a "sort the pile" product. |
| **Offshore staff** | 2023 AICPA MAP survey (1,100+ firms): "about 30% said they outsourced domestically", "25% said they outsourced to offshore workers". The example offshore team does exactly this: they "gather and organize data from clients' documents" ([Journal of Accountancy, 1 Nov 2024](https://www.journalofaccountancy.com/issues/2024/nov/offshoring-for-cpa-firms-the-hows-and-whys.html)). A 2025 MAP figure of 29% "leverage offshoring" appears only in secondary coverage ([Accounting Today](https://www.accountingtoday.com/news/making-outsourcing-work-for-your-accounting-firm), not opened). | Offshore sorting sets a price ceiling for automated sorting. |
| **Send-out scan-and-organize** | SurePrep's 1040SCANverify sends documents to "SurePrep Onshore or Offshore" staff, who bookmark and organize them into SPbinder ([Thomson Reuters help](https://www.thomsonreuters.com/en-us/help/ultratax-cs/tax-automation/sureprep-service-types.html)). | Vault's job, sold as a service, for US 1040s. |
| **Capture tools** (Dext, Hubdoc, AutoEntry) | Prices are in [market-research.md](market-research.md). They extract into a ledger; filing into workpaper folders is a side effect. | Unchanged. |
| **Thailand: one LINE group per client, a monthly drop** | "ลูกค้า 1 บริษัท = 1 กลุ่ม LINE" is Paypers' own firm setup ([paypers.ai/solutions/accounting-firm](https://paypers.ai/solutions/accounting-firm/)). Offices ask for documents monthly; one asks for them between the 1st and 3rd of each month ([VB & Partners](https://vbapartners.com/accounting-services/), search snippet). One office sends its messenger to collect "ในกรณีที่มีเอกสารจำนวนมาก" (when there are many documents) ([BMU](https://bmu.co.th/service/accounting-services/financial-statement-close/), search snippet). | In Thailand the pile is plausibly a **monthly chat dump**, not a December box. |

## 4. Products that already classify or organize documents for firms

**Plainly: yes, products already sort a mixed client pile into workpaper folders.** In US individual tax (1040), SurePrep 1040SCAN ORGANIZE, GruntWorx Organize, StanfordTax, and TaxCaddy auto-categorization take a mixed set of source documents and put each page into a tax category or bookmarked binder. Financial Cents' AI File Routing (September 2026) files each client upload into the firm's own existing folders, automatically or after approval. It ships on every plan. Canopy says its intake renames and categorizes "using global firm rules", which weakens the claim in [market-research.md](market-research.md) that none of these products offer a rule the firm writes.

| Product | What it does with the pile | Launch / date | Price (public) | Does Vault's job? |
|---|---|---|---|---|
| **Financial Cents AI File Routing** | "files a copy in the best-fit folder, using project context to land the right year or period folder", and "only ever files within that same client's existing folders". It starts in "Always Ask" mode and can switch to "Just Do It". Sister agents rename to the firm's convention and validate uploads. ([Financial Cents AI page](https://financial-cents.com/artificial-intelligence/)) | 25 Sep 2026 ([CPA Practice Advisor](https://www.cpapracticeadvisor.com/2026/09/25/financial-cents-launches-ai-agents-to-eliminate-accounting-busywork/190584/)) | "available on every Financial Cents plan" (the trade press says free). Scale is USD 69/user/month annually or 89 monthly ([help centre](https://help.financial-cents.com/en/articles/6079564-pricing-faq-s), search snippet). | **Yes**, for uploads one at a time into firm folders, with a review mode |
| **SurePrep 1040SCAN ORGANIZE** (Thomson Reuters) | "OCR technology organizes and bookmarks client source documents into an electronic workpaper file"; sorts into SPbinder folders. Marketing: "Automatically sort, bookmark, and organize workpapers into an index tree" ([help](https://www.thomsonreuters.com/en-us/help/ultratax-cs/tax-automation/sureprep-service-types.html), [product](https://tax.thomsonreuters.com/en/products/sureprep-1040scan)) | Long-standing (not dated here) | Not public (demo only) | **Yes**, for US 1040s |
| **GruntWorx Organize** (Copanion) | OCR builds a bookmarked PDF, with categories such as Income, Adjustments, and Medical ([Drake KB](https://kb.drakesoftware.com/KB/GruntWorx/12922.htm), search snippet) | Since about 2010 ([CPA Practice Advisor 2010](https://www.cpapracticeadvisor.com/2010/07/08/gruntworx-organize-2/50552/)) | USD 5/return in 2014, about USD 0.20/page in 2019 (secondary, old; [2019 review](https://www.cpapracticeadvisor.com/2019/08/13/2019-review-of-gruntworx-tax-automation-and-organization/34447/)) | **Yes**, for US 1040s |
| **StanfordTax** | "Automatically bookmark, rename, and organize tax documents in 1040 order"; "Trusted by 800+ accounting firms"; claims "75%+ less time organizing tax documents" ([stanfordtax.com](https://stanfordtax.com/)) | AI organizers Dec 2023 ([CPA PA](https://www.cpapracticeadvisor.com/2023/12/13/stanford-tax-adds-ai-to-automate-client-organizers-for-more-efficient-tax-workflows/99135), search snippet). Inside Karbon from 4 Dec 2025, US only. | Not on the homepage | **Yes**, for US 1040s |
| **TaxCaddy auto-categorization** (Thomson Reuters) | "analyze[s] each document page and automatically sort[s] them into their appropriate tax categories and forms". It splits multi-document PDFs; categories include bank statements and receipts; unmatched pages go to "Uncategorized". PDF only. ([help](https://www.thomsonreuters.com/en-us/help/sureprep/taxcaddy/work-with-documents/upload-files-to-clients-uploaded-documents/document-auto-categorization.html)) | Beta 21 Jan 2025 (release-note title, [link](https://www.thomsonreuters.com/en-us/help/sureprep/release-notes/taxcaddy-release-notes/2025-1-21-beta-access-to-document-auto-categorizat.html), page now 404) | Not public | **Mostly**: sorts a mixed PDF into categories, US tax |
| **Canopy Smart Intake** | "Automatically rename and categorize incoming documents using global firm rules — no more manual sorting." ([Canopy blog](https://www.getcanopy.com/blog/product-update-smart-intake-is-here/)) Later it "recognizes, renames, and files uploaded documents" and claims 20–50 minutes saved per client. | 22 Jul 2025; tax workflow suite 2026 | Canopy Standard USD 74/user/month annually (market note); intake pricing not stated | **Mostly**, and it has firm rules |
| **TaxDome AI** | "Documents uploaded by clients are instantly tagged with relevant categories" and renamed ("IMG_2024_12_33.pdf" becomes a named W-2) ([CPA PA, 6 Aug 2024](https://www.cpapracticeadvisor.com/2024/08/06/taxdome-launches-industry-first-ai-system-to-transform-client-document-management-in-time-for-tax-season/108759/)) | 6 Aug 2024 | Within TaxDome (USD 1,500/yr at entry, per market note) | **Partly**: tags and names rather than folders; recognition started with US tax forms and IDs |
| **Liscio File Intelligence** | "identifies the document and names it to your firm's convention"; "274+ document types"; "Anything unmatched is flagged for your team to review" ([Liscio](https://www.liscio.me/features/file-intelligence)) | Not dated | Not public | **Partly** (names and flags, folder logic unclear) |
| **SmartVault SmartRequestAI** | Request list from the prior-year return; "Every upload files into the right client folder as it arrives"; builds a "bookmarked prep-ready workpaper" ([SmartVault](https://www.smartvault.com/srai)) | Announced 22 Jul 2025 ([CPA PA](https://www.cpapracticeadvisor.com/2025/07/22/smartvault-to-launch-smartrequestai-to-automate-document-collection-and-client-intake-process-for-tax-professionals/165337/)) | USD 15/return in bundles of 50, on top of SmartVault (market note) | **Yes**, when the intake is request-driven |
| **CCH Axcess Client Collaboration** (Wolters Kluwer) | "AI-powered document classification, data extraction, and smart assistants"; automates "intake, request lists, document classification, and secure messaging" ([CPA PA, 21 Oct 2025](https://www.cpapracticeadvisor.com/2025/10/21/wolters-kluwer-launches-cch-axcess-client-collaboration-powered-by-expert-ai/171381/)) | 21 Oct 2025 | Not public | **Partly** (classification inside a tax suite) |
| **IRIS** document manager | "automates tagging and filing" for CPAs ([Accounting Today, 2 Nov 2026](https://www.accountingtoday.com/news/iris-releases-document-manager-that-auto-tags-and-files-client-documents)) | 2 Nov 2026 | Not stated | Partly (details thin) |
| **Thomson Reuters Ready to Review** | Agentic 1040 "gather and tax prep" on CoCounsel; a customer cites about an hour saved per simple 1040 ([TR, 15 Dec 2025](https://www.thomsonreuters.com/en-us/posts/innovation/introducing-ready-to-review-thomson-reuters-agentic-ai-for-1040-prep/)) | GA 15 Dec 2025 | Not public | Adjacent (the whole return, not the pile) |
| AI tax-prep startups | Filed (USD 17.2M, May 2025, [TechCrunch](https://techcrunch.com/2025/05/21/filed-raises-17m-to-automate-the-drudgery-of-tax-prep/); document management named as *future* scope), Juno (USD 12M seed, Apr 2026), Accrual (USD 75M, Feb 2026), Abacus (USD 6.6M, Jul 2025), Accordance (USD 13M, Sep 2025), Soraban (about USD 20/return per [SourceForge](https://sourceforge.net/software/product/Soraban), secondary) | 2025–2026 | Various | Intake classification is one step inside prep automation. Headlines only, not read in full. |
| Thomson Reuters acquired **Additive** | K-1 extraction ([TR, 16 Sep 2025](https://www.thomsonreuters.com/en/press-releases/2025/september/thomson-reuters-acquires-additive-a-specialist-in-ai-powered-tax-document-processing)) | 16 Sep 2025 | n/a | Adjacent |

**Read across.** In the US, AI intake is now a commodity checkbox in the practice-management and tax suites firms already pay for, often at no extra charge. Vault's remaining US differences are these:

- A bookkeeping folder scheme (Income, Expenses, Payroll, Bank Statements) rather than 1040 order.
- Sorting a whole batch rather than each upload.
- An explicit rule that runs before the model and doubles as a saved search.

Financial Cents already files into the firm's own folders, and Canopy already uses firm rules. Those differences are thin.

## 5. Thailand

**How documents reach the office.** No survey quantifies the channel. The evidence points to LINE groups, phone photos, and paper:

- Paypers' firm offer is built on one LINE group per client ([Paypers](https://paypers.ai/solutions/accounting-firm/)).
- A Bangkok software founder describes an office's LINE as "twelve group chats, one per client, full of photographed receipts, half-readable bank slips" ([Simplico](https://www.simplico.net/2026/04/28/the-accounting-software-your-firm-uses-is-built-for-your-clients-not-for-you/)).
- Offices take documents monthly, and some send couriers for large batches (section 3).
- Only 22,259 operators use the Revenue Department's e-Tax Invoice & e-Receipt system ([RD, 11 Sep 2569](https://www.rd.go.th/fileadmin/user_upload/news/2569thai/news21_2569.pdf)). Most tax invoices are therefore still paper, and they reach the office as paper or photos. That is an inference; the RD does not say it.
- Original paper must still be kept, at least 5 years under the Accounting Act ([CPD Class](https://cpdclass.com/blog/accounting-document-retention), search snippet).

**Deadlines.** The cadence is monthly plus a peak from January to May.

| Obligation | Deadline | Source |
|---|---|---|
| VAT (ภ.พ.30) | 15th of the following month on paper, 23rd online (the December 2026 calendar shows 15 Dec and 23 Dec) | [RD tax calendar, updated 9 Nov 2026](https://www.rd.go.th/62348.html) |
| Withholding (ภ.ง.ด.1/2/3/53/54) | 8 Dec on paper and 15 Dec online, on the December 2026 calendar | Same |
| AGM to approve statements (Dec year-end) | By 30 Apr 2569; file statements with DBD within one month of the meeting. Partnerships by 2 Jun 2569. | [PPTV, 23 May 2569](https://www.pptvhd36.com/wealth/economic/276130) |
| Corporate income tax (ภ.ง.ด.50) | "ภายใน 150 วันนับแต่วันสุดท้ายของรอบระยะเวลาบัญชี" | [RD statement](https://rd.go.th/46202.html) |
| Personal income tax (ภ.ง.ด.90/91) | Paper by 31 Mar 2569, online by 8 Apr 2569; 6,265,683 returns filed by 1 Mar 2569 | [InfoQuest, 13 Mar 2569](https://www.infoquest.co.th/2026/576625) |

**Market size.**

| Measure | Figure | Source |
|---|---|---|
| Registered bookkeepers (ผู้ทำบัญชี) | 82,780 in 2568; 89,130 as of August 2026 | [Commerce News Agency](https://www.commercenewsagency.com/news/9674) |
| Juristic persons | 967,210 on 31 Dec 2568; 907,151 required to file FY2568 statements | Same; [Post Today](https://www.posttoday.com/smart-sme/744581) |
| DBD-certified quality offices (สำนักงานบัญชีคุณภาพ) | 191 ([Naewna, 20 Dec 2568](https://www.naewna.com/business/936051)); 195 ([Commerce News Agency, Aug 2026](https://www.commercenewsagency.com/news/9674)) | |
| Accounting offices registered as juristic persons | 4,186, from a Ministry of Commerce provincial page seen only as a search snippet ([moc.go.th](https://trat.moc.go.th/th/content/category/detail/id/69/cid/161/iid/133967)). **Unverified.** Most bookkeepers are probably individuals or unregistered offices. | |
| FlowAccount partner network | "Join over 6,000 accounting firms and freelance accountants partnering with FlowAccount". The same page also says 5,000 and 1,000 ([FlowAccount](https://flowaccount.com/en/accountingfirm/businessowner)). | |

**Monthly fees.** These are vendor sites, not statistics (weak):

- FlowAccount's directory says "Accounting firm services start from 3,000 baht per month" ([FlowAccount](https://flowaccount.com/en/accountingfirm/businessowner)).
- An office's 2026 guide gives 1,500–3,000 baht for new or tiny firms, 3,000–6,000 mid, and 6,000–15,000+ high. A licensed auditor's sign-off adds about 8,000–20,000 baht a year, usually not included ([aplusme, 21 Jun 2569](https://aplusme.org/blog/accounting-service-fees-comparison-2026.html)).

**Thai tools.**

| Tool | What it does | Price | Overlap with Vault |
|---|---|---|---|
| **Paypers for accounting offices** | One LINE group per client company. "AI อ่านและบันทึกให้อัตโนมัติ"; "แยกประเภทเอกสาร หมวดค่าใช้จ่าย VAT และหัก ณ ที่จ่าย". "แต่ละบริษัทมีโฟลเดอร์ Drive และชีทสรุปของตัวเอง". The features page adds Drive folders sorted automatically by business, year, and month, with up to 30 AI-picked expense categories. ([firm page](https://paypers.ai/solutions/accounting-firm/), [features](https://paypers.ai/guide/features/)) | Per company, 3-month minimum, tiers of 5–9, 10–29, and 30+ companies; no public price | **High** for receipts and slips. Vault adds non-receipt documents, firm rules, a review queue, and search. |
| **ACCOS** (Bot and Life) | "ผู้ช่วยบัญชี AI ที่อ่าน จัดหมวดหมู่ และเตรียมข้อมูลเอกสารบัญชี" for export to PEAK, FlowAccount, and Express ([ACCOS](https://accos.app/th/blog/ai-ocr-future-of-accounting)) | Per company through partners; 1 token = 1 page | Medium–high; aimed at offices |
| **FlowAccount AutoKey** | AI-OCR "turn piles of receipts and expenses into accounting entries"; "Free for Accountant Partner" ([FlowAccount](https://flowaccount.com/en/functions/accounting)) | Free to partner accountants | Medium (capture, not folders) |
| **taxcount studio** | "จำแนกประเภทเอกสารให้อัตโนมัติ"; splits a multi-document file; receipts, tax invoices, slips, and statements ([taxcount](https://www.taxcount.co/ai-document-scan-taxcount-studio/)) | Not stated | Medium (owner-facing) |
| **Bilbo** | LINE receipt bot; "แยกหมวดและรวมยอดทั้งเดือนให้"; invite an accountant; Drive folder ([bilbo-app.com](https://bilbo-app.com/)) | Free start, monthly packages | Low–medium (a Paypers competitor) |
| **PEAK** | Online accounting with AI-assisted entry ([PEAK](https://www.peakaccount.com/)) | From 208 baht/month (homepage, search snippet) | Low |

**No Thai product I found sorts a mixed year-end pile into workpaper folders with firm-written rules and cross-client search.** But Paypers' own firm product already does the receipt-classification half, monthly, which is likely to keep the pile small for Paypers clients.

## 6. Fit scorecard

Scale: 1 is bad for Vault and 5 is good for Vault.

| Dimension | US small firms | Thai accounting offices | Reasoning and sources |
|---|---|---|---|
| **Pain intensity** | 3 | 3 (uncertain) | Client documents are the top workflow pain (65.2%, [Financial Cents](https://landingpage.financial-cents.com/hubfs/2024%20Report%20-%20State%20of%20Accounting%20Workflow%20Automation.pdf)), but the measured part is chasing. Sorting pain is verbatim and real ([Intuit community](https://accountants.intuit.com/community/proseries-product-discussions-9/billing-opinion-62993)) but unmeasured. In Thailand, the 12-to-1 entity ratio ([Commerce News Agency](https://www.commercenewsagency.com/news/9674)) and LINE photo chats suggest load, with no time data. |
| **Frequency** | 2 | 4 | US tax is seasonal (January–April plus October extensions). Thai VAT and withholding are monthly, plus a January–May close ([RD calendar](https://www.rd.go.th/62348.html), [PPTV](https://www.pptvhd36.com/wealth/economic/276130)). But that is a *monthly* sort, not the year-end pile Vault demos. |
| **Inadequacy of current alternatives** | 1 | 3 | US: Financial Cents, TaxDome, Canopy, Liscio, SmartVault, TaxCaddy, StanfordTax, SurePrep, and GruntWorx all do it, often bundled (section 4). Thailand: tools capture receipts (Paypers, FlowAccount, ACCOS), but none found does a rules-first folder sort and search across all document types. |
| **Willingness to pay** | 1 | 2 (unknown) | US: AI routing is "available on every Financial Cents plan" and per-return intake is USD 15 (SmartVault); a standalone sorter competes with free. Thai offices earn from 3,000 baht/month per client ([FlowAccount](https://flowaccount.com/en/accountingfirm/businessowner)); FlowAccount gives partner accountants AutoKey free. No Thai WTP data. |
| **Reachability through Paypers** | 1 | 4 | Paypers is Thai with "33,011+" businesses on its homepage (1 Dec 2026), a firm product, and LINE groups per client ([paypers.ai](https://paypers.ai/)). No US presence. Minus one in Thailand because Vault is English-only with US forms ([README](../README.md)). |
| **Overall** | **1.6 — no fit** | **3.2 — plausible, unproven** | Thailand is the only case worth testing, and as an extension of Paypers' firm product rather than a separate desk. |

## 7. Riskiest assumptions and the cheapest test for each

| # | Assumption | Why it is risky | Cheapest test | Pass signal |
|---|---|---|---|---|
| 1 | Thai offices spend material time **sorting**, not just chasing | Every quantified survey measures chasing (section 2) | **Five to eight interviews** with offices that serve Paypers customers (script below), plus one observed session: time how long the office takes to turn one client's monthly LINE batch into filed work | At least 3 of 5 offices spend 2+ staff hours per client per month (or per close) sorting and renaming, and name it unprompted |
| 2 | A **pile** forms at all for Paypers clients | Paypers already files receipts monthly into Drive by business, year, and month ([features](https://paypers.ai/guide/features/)) | Pull Paypers firm-plan data: the share of documents that are not receipts or slips, the manual recategorization rate, and how many firm customers there are. Ask the Paypers team; it costs nothing. | Over 30% of documents an office handles arrive outside Paypers (bank statements, 50 ทวิ certificates, payroll, social security) |
| 3 | Offices will **pay**, or pay more, for the sort | Free bundles in the US; FlowAccount is free to partners | A fake door on the Paypers firm page ("จัดเอกสารปิดงบทั้งปีในคลิกเดียว", meaning "file the whole year's closing documents in one click") with a price shown; ask the price question in interviews | 5% or more of firm-page visitors click; at least 2 of 5 interviewees name a price per company per month |
| 4 | **Firm-written rules** matter to buyers | Canopy already sells "global firm rules"; TR says inconsistent bookmarking slows review | In interviews, ask for their folder and naming convention and whether staff follow it; show the rule screen | At least 3 of 5 have a written convention that staff break |
| 5 | The model works on **Thai** documents | Vault is English-only; TypeSafe marks image input not production-ready ([README](../README.md)) | Run 200 anonymized Thai documents (with consent, from Paypers' corpus) through the classifier; measure accuracy and the review rate | 90% or more correct with 20% or less sent to review |
| 6 | The US is worth entering | Section 4 | Do not test. If it must be tested, interview 5 US firms on TaxDome or Financial Cents and ask whether AI routing is "good enough". | n/a |

**Interview script** (30 minutes; ask about the last time, not opinions):

1. When did you last close a year for a client? Walk me through it from the day the documents arrived. (ปิดงบลูกค้าครั้งล่าสุดเมื่อไหร่ เล่าตั้งแต่วันที่เอกสารมาถึง)
2. How did the documents arrive: LINE, Drive, email, paper, or Paypers? In what proportion? (เอกสารมาทางไหนบ้าง สัดส่วนประมาณเท่าไร)
3. What happens to a document between arriving and being keyed into Express, PEAK, or FlowAccount? Who does it? (เอกสารมาถึงแล้ว ก่อนบันทึกเข้าโปรแกรม ต้องทำอะไรกับมันบ้าง ใครทำ)
4. How long did sorting, renaming, and finding documents take for that client: per month, and at close? (เวลาที่ใช้คัดแยก ตั้งชื่อ หาเอกสาร ต่อเดือน และตอนปิดงบ)
5. Which document types are hardest to place? Bank statements, 50 ทวิ, payroll, social security, invoices against receipts? (เอกสารประเภทไหนแยกยากที่สุด)
6. What is your folder and naming convention? Does everyone follow it? (มีรูปแบบโฟลเดอร์และชื่อไฟล์ไหม ทุกคนทำตามไหม)
7. What did you try to fix it, and why did you stop? (เคยลองแก้ด้วยวิธีหรือเครื่องมืออะไร ทำไมเลิกใช้)
8. How many clients does each staff member carry? Which month is worst? (พนักงานหนึ่งคนดูแลลูกค้ากี่ราย เดือนไหนหนักที่สุด)
9. What do you charge a client per month, and does the price change with document volume? (คิดค่าบริการต่อเดือนเท่าไร ขึ้นกับจำนวนเอกสารไหม)
10. If this sorting disappeared, what would you do with the time? What would it be worth per client per month? (ถ้างานคัดแยกหายไป จะเอาเวลาไปทำอะไร คุ้มจ่ายต่อบริษัทต่อเดือนเท่าไร)

**Corrections the current pitch needs.** These are not edits; the pitch files were left untouched.

- The slide headline "Everyone sells the step after the pile." is contradicted by section 4.
- The market note's line "None of the pages above offer a preparer-written rule … that runs first" should be checked against Canopy's "global firm rules" wording before it is said in the room.

## 8. Slide-ready lines

1. "65.2% of firm owners said getting documents and information from clients was their biggest workflow problem." Source: [Financial Cents, State of Accounting Workflow Automation 2024, p. 10](https://landingpage.financial-cents.com/hubfs/2024%20Report%20-%20State%20of%20Accounting%20Workflow%20Automation.pdf).
2. "Accountants report losing about five hours a week moving, re-entering, or reconciling information across tools." Source: [Intuit 2026 Accountant Tech Survey](https://www.firmofthefuture.com/news/accountant-tech-survey-2026/).
3. A preparer, on the pile: "Downloading, organizing and getting rid of crap takes longer than preparing the tax return itself." Source: [Intuit ProSeries community, Mar 2023](https://accountants.intuit.com/community/proseries-product-discussions-9/billing-opinion-62993).
4. "Thailand has 89,130 registered bookkeepers for 967,210 companies, and only 22,259 businesses use e-Tax Invoice." Sources: [Commerce News Agency, Aug 2026](https://www.commercenewsagency.com/news/9674); [Revenue Department, Sep 2026](https://www.rd.go.th/fileadmin/user_upload/news/2569thai/news21_2569.pdf).
5. The honest competition line: "In the US, filing client uploads into folders is already a bundled feature; Financial Cents ships AI File Routing on every plan." Source: [Financial Cents](https://financial-cents.com/artificial-intelligence/), [CPA Practice Advisor, 25 Sep 2026](https://www.cpapracticeadvisor.com/2026/09/25/financial-cents-launches-ai-agents-to-eliminate-accounting-busywork/190584/).

## Appendix: what I could not verify

- **Reddit** (r/taxpros, r/Accounting, r/Bookkeeping): searches returned no threads, so the practitioner voices above come from the Intuit community instead. **AccountingWEB** threads refused fetch.
- **Karbon State of Practice Management**: no 2025 or 2026 edition with document-collection hours turned up. Karbon's [State of AI in Accounting 2026](https://a.storyblok.com/f/321253/x/e2116b7c8a/the-state-of-ai-in-accounting-report-2026-by-karbon.pdf) (593 respondents, October 2025) reports "60 minutes a day" saved with AI in general, which is not sorting-specific.
- **Pages that refused automated fetch (403)**, where figures come from search snippets or secondary coverage: TaxDome's press release and help pages, the NATP release, Wolters Kluwer, Matichon, Kaohoon, Thai Post, the DBD news page, and the DBD open data portal.
- **Unverified figures**: the count of Thai accounting offices (4,186); Paypers' firm pricing (not public); current SurePrep and GruntWorx prices; the 2025 Financial Cents report's percentage (I could not reach the PDF); and the 2025 AICPA MAP "29% offshoring" figure (seen only in a search snippet).
- **No independent time study** of document sorting exists in any source I found, in any country.
