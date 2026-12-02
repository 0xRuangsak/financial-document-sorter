//! One decision: a rule if any rule hits, otherwise Jev, otherwise keywords.
//! Rules are resolved by the caller only in the sense that this function
//! always checks them first, even if an AI answer was already fetched.

use crate::extract::DocText;
use crate::keywords;
use crate::rules::{self, Rule};
use crate::taxonomy;
use chrono::NaiveDate;
use serde_json::Value;
use uuid::Uuid;

#[derive(Debug, Clone, PartialEq)]
pub struct AiAnswer {
    pub folder: String,
    pub confidence: f32,
    pub probabilities: Value,
    pub model: String,
    pub belongs_noul: Option<f32>,
    pub vendor: Option<String>,
    pub amount_cents: Option<i64>,
    pub doc_date: Option<NaiveDate>,
    pub used_image: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Source {
    Rule,
    Jev,
    Keyword,
    Manual,
    /// Waiting in the inbox. Not a decision yet.
    Pending,
}

impl Source {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Rule => "rule",
            Self::Jev => "jev",
            Self::Keyword => "keyword",
            Self::Manual => "manual",
            Self::Pending => "pending",
        }
    }

    pub fn parse(raw: &str) -> Option<Self> {
        Some(match raw {
            "rule" => Self::Rule,
            "jev" => Self::Jev,
            "keyword" => Self::Keyword,
            "manual" => Self::Manual,
            "pending" => Self::Pending,
            _ => return None,
        })
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct Decision {
    pub folder: String,
    pub confidence: f32,
    pub source: Source,
    pub rule_id: Option<Uuid>,
    pub rule_name: Option<String>,
    pub vendor: Option<String>,
    pub amount_cents: Option<i64>,
    pub doc_date: Option<NaiveDate>,
    pub needs_review: bool,
    pub belongs_noul: Option<f32>,
    pub model: Option<String>,
    pub probabilities: Option<Value>,
    pub detail: String,
}

/// A file that has arrived but has not been sorted. It sits in the inbox with
/// whatever the text layer already shows, so the pile can be searched.
pub fn pending(doc: &DocText) -> Decision {
    Decision {
        folder: taxonomy::INBOX.into(),
        confidence: 0.0,
        source: Source::Pending,
        rule_id: None,
        rule_name: None,
        vendor: doc.fields.vendor.clone(),
        amount_cents: doc.fields.amount_cents,
        doc_date: doc.fields.doc_date,
        needs_review: false,
        belongs_noul: None,
        model: None,
        probabilities: None,
        detail: "Waiting in the inbox.".into(),
    }
}

pub fn decide(
    doc: &DocText,
    client_id: Uuid,
    rules: &[Rule],
    ai: Option<&AiAnswer>,
    model_note: Option<&str>,
) -> Decision {
    if let Some(rule) = rules::first_match(rules, client_id, doc) {
        return Decision {
            folder: rule.folder_slug.clone(),
            confidence: 1.0,
            source: Source::Rule,
            rule_id: Some(rule.id),
            rule_name: Some(rule.name.clone()),
            vendor: doc.fields.vendor.clone(),
            amount_cents: doc.fields.amount_cents,
            doc_date: doc.fields.doc_date,
            needs_review: false,
            belongs_noul: None,
            model: None,
            probabilities: None,
            detail: format!("Rule: {}", rule.name),
        };
    }

    if let Some(ai) = ai {
        if taxonomy::is_folder(&ai.folder) {
            let vendor = ai.vendor.clone().or_else(|| doc.fields.vendor.clone());
            let amount = ai.amount_cents.or(doc.fields.amount_cents);
            let date = ai.doc_date.or(doc.fields.doc_date);
            let image = if ai.used_image { " · image" } else { "" };
            // The model can be sure of a folder the words still cast doubt
            // on: an invoice marked paid, or a client's own mileage log.
            let hit = keywords::classify(&doc.filename, &doc.text);
            let doubt = hit.doubt.filter(|_| hit.folder == ai.folder);
            let detail = match &doubt {
                Some(doubt) => format!("{}{image}. But {doubt}.", ai.model),
                None => format!("{}{image}", ai.model),
            };
            return Decision {
                folder: ai.folder.clone(),
                confidence: ai.confidence.clamp(0.0, 1.0),
                source: Source::Jev,
                rule_id: None,
                rule_name: None,
                vendor,
                amount_cents: amount,
                doc_date: date,
                needs_review: doubt.is_some() || taxonomy::needs_review(ai.confidence, ai.belongs_noul),
                belongs_noul: ai.belongs_noul,
                model: Some(ai.model.clone()),
                probabilities: Some(ai.probabilities.clone()),
                detail,
            };
        }
    }

    let hit = keywords::classify(&doc.filename, &doc.text);
    let unreadable = doc.text.trim().is_empty();
    let photo = is_photo(&doc.filename);
    let mut confidence = hit.confidence;
    // A shop receipt is proof of payment and a business cost at once. Which
    // folder it goes in is the firm's habit, not something the words decide,
    // so Clerkbox asks until a rule settles it for that vendor.
    let convention = hit.folder == "receipts";
    let doubt = if photo && !unreadable && hit.folder != "other" {
        confidence = confidence.min(0.6);
        Some("it is a phone photo and the total may be faint, so check it against the picture".to_string())
    } else if convention {
        Some("your firm may book it in Receipts or Expenses, so Clerkbox asks until a rule decides".to_string())
    } else {
        hit.doubt.clone()
    };
    let mut detail = match &hit.term {
        Some(term) if term == "filename tax form" => "The file name looks like a tax form.".to_string(),
        Some(_) if unreadable => "Clerkbox could not read any words in this file; its name points to this folder.".into(),
        None if unreadable => "Clerkbox could not read any words in this file, and its name does not point to a folder.".into(),
        Some(term) => {
            let looks = format!("Looks like {} (“{term}”)", kind_of(&hit.folder));
            match &doubt {
                Some(doubt) => format!("{looks}, but {doubt}."),
                None => format!("{looks}."),
            }
        }
        None if doc.fields.amount_cents.is_none() && doc.fields.doc_date.is_none() => {
            "Nothing in it points to a folder and it has no amount or date; it reads like a note, so check it.".into()
        }
        None => "Nothing in the file clearly points to a folder, so check it.".into(),
    };
    if let Some(note) = model_note {
        detail = format!("{detail} {note}");
    }
    Decision {
        folder: hit.folder,
        confidence,
        source: Source::Keyword,
        rule_id: None,
        rule_name: None,
        vendor: doc.fields.vendor.clone(),
        amount_cents: doc.fields.amount_cents,
        doc_date: doc.fields.doc_date,
        needs_review: doubt.is_some() || taxonomy::needs_review(confidence, None),
        belongs_noul: None,
        model: None,
        probabilities: None,
        detail,
    }
}

/// A phone photo or scan saved as an image, rather than a PDF with text.
pub fn is_photo(filename: &str) -> bool {
    let lower = filename.to_ascii_lowercase();
    [".jpg", ".jpeg", ".png", ".heic", ".webp"].iter().any(|ext| lower.ends_with(ext))
}

/// "a receipt", "an invoice": how a reason names a folder's kind of document.
fn kind_of(folder: &str) -> &'static str {
    match folder {
        "income" => "income",
        "expenses" => "an expense record",
        "payroll" => "a payroll record",
        "bank_statements" => "a bank statement",
        "tax_forms" => "a tax form",
        "invoices" => "an invoice",
        "receipts" => "a receipt",
        _ => "a document",
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::extract::analyze;
    use crate::rules::{Rule, RuleField, RuleOp};
    use serde_json::json;

    fn staples() -> DocText {
        analyze(
            "staples-store-slip.pdf",
            "STAPLES\nStore receipt\nVendor: Staples\nSubtotal: $80.00\nTotal: $86.40\nDate: November 2, 2025\n",
        )
    }

    fn staples_rule() -> Rule {
        Rule {
            id: Uuid::from_u128(2),
            client_id: None,
            name: "Staples is always Expenses".into(),
            field: RuleField::Vendor,
            op: RuleOp::Contains,
            pattern: "Staples".into(),
            folder_slug: "expenses".into(),
            priority: 300,
            saved_search: true,
        }
    }

    fn ai_receipts() -> AiAnswer {
        AiAnswer {
            folder: "receipts".into(),
            confidence: 0.98,
            probabilities: json!({"receipts": 0.98, "expenses": 0.02}),
            model: "jev-1.14.0".into(),
            belongs_noul: Some(0.45),
            vendor: Some("Staples".into()),
            amount_cents: Some(8640),
            doc_date: NaiveDate::from_ymd_opt(2025, 11, 2),
            used_image: false,
        }
    }

    #[test]
    fn rule_outranks_a_confident_jev_receipt() {
        let doc = staples();
        let decision = decide(&doc, Uuid::nil(), &[staples_rule()], Some(&ai_receipts()), None);
        assert_eq!(decision.source, Source::Rule);
        assert_eq!(decision.folder, "expenses");
        assert_eq!(decision.confidence, 1.0);
        assert!(!decision.needs_review);
        assert_eq!(decision.amount_cents, Some(8640));
        assert!(decision.model.is_none());
    }

    #[test]
    fn jev_is_used_when_no_rule_matches() {
        let doc = analyze("IMG_4471.jpg", "Cedar Street Coffee\nReceipt\nTotal $14.25\n");
        let mut ai = ai_receipts();
        ai.vendor = Some("Cedar Street Coffee".into());
        ai.amount_cents = Some(1425);
        ai.used_image = true;
        let decision = decide(&doc, Uuid::nil(), &[], Some(&ai), None);
        assert_eq!(decision.source, Source::Jev);
        assert_eq!(decision.folder, "receipts");
        assert_eq!(decision.vendor.as_deref(), Some("Cedar Street Coffee"));
        assert!(decision.detail.contains("image"));
        assert!(!decision.needs_review);
    }

    #[test]
    fn keyword_fallback_marks_unknown_files_for_review() {
        let doc = analyze("landlord-note.txt", "Please call the landlord about the leak.");
        let decision = decide(
            &doc,
            Uuid::nil(),
            &[],
            None,
            Some("Jev is not configured."),
        );
        assert_eq!(decision.source, Source::Keyword);
        assert_eq!(decision.folder, "other");
        assert!(decision.needs_review);
        assert!(decision.detail.contains("Jev is not configured"));
    }

    #[test]
    fn pending_waits_in_the_inbox_with_its_fields() {
        let decision = pending(&staples());
        assert_eq!(decision.folder, taxonomy::INBOX);
        assert_eq!(decision.source, Source::Pending);
        assert_eq!(decision.source.as_str(), "pending");
        assert_eq!(Source::parse("pending"), Some(Source::Pending));
        assert_eq!(decision.vendor.as_deref(), Some("Staples"));
        assert_eq!(decision.amount_cents, Some(8640));
        assert!(!decision.needs_review);
    }

    #[test]
    fn keyword_receipt_asks_until_a_rule_decides() {
        let decision = decide(&staples(), Uuid::nil(), &[], None, Some("Jev request failed."));
        assert_eq!(decision.folder, "receipts");
        assert_eq!(decision.source, Source::Keyword);
        assert!(decision.needs_review, "Receipts or Expenses is the firm's call");
        assert!(decision.detail.contains("Receipts or Expenses"));
        let ruled = decide(&staples(), Uuid::nil(), &[staples_rule()], None, None);
        assert!(!ruled.needs_review);
    }

    #[test]
    fn a_file_without_words_says_so() {
        let doc = analyze("floorplan.xlsx", "");
        let decision = decide(&doc, Uuid::nil(), &[], None, None);
        assert!(decision.detail.contains("could not read any words"), "{}", decision.detail);
        assert!(decision.detail.contains("does not point"), "{}", decision.detail);
    }

    #[test]
    fn a_receipt_photo_is_checked_and_says_why() {
        let doc = analyze("IMG_4471.jpg", "CEDAR STREET COFFEE\nReceipt\nTOTAL $14.25\n");
        let decision = decide(&doc, Uuid::nil(), &[], None, None);
        assert_eq!(decision.folder, "receipts");
        assert!(decision.needs_review);
        assert!(decision.confidence < taxonomy::REVIEW_CONFIDENCE);
        assert_eq!(
            decision.detail,
            "Looks like a receipt (“receipt”), but it is a phone photo and the total may be faint, so check it against the picture."
        );
    }

    #[test]
    fn an_invoice_marked_paid_is_checked_with_or_without_the_ai() {
        let doc = analyze("adobe-invoice-nov.pdf", "Adobe\nInvoice\nTotal $59.99\nPAID\nPaid by Visa ending 4242\n");
        let decision = decide(&doc, Uuid::nil(), &[], None, None);
        assert_eq!(decision.folder, "invoices");
        assert!(decision.needs_review);
        assert_eq!(
            decision.detail,
            "Looks like an invoice (“invoice”), but it is marked paid, so it may belong in Receipts or Expenses."
        );
        let mut ai = ai_receipts();
        ai.folder = "invoices".into();
        let decision = decide(&doc, Uuid::nil(), &[], Some(&ai), None);
        assert_eq!(decision.source, Source::Jev);
        assert!(decision.needs_review);
        assert!(decision.detail.contains("marked paid"), "{}", decision.detail);
    }

    #[test]
    fn a_mileage_log_and_a_note_are_checked() {
        let log = analyze("mileage_log_2025.xlsx", "Mileage log 2025\nTotal business miles\t1842\n");
        let decision = decide(&log, Uuid::nil(), &[], None, None);
        assert_eq!(decision.folder, "expenses");
        assert!(decision.needs_review);
        assert!(decision.detail.starts_with("Looks like an expense record (“mileage log”), but"), "{}", decision.detail);
        let note = analyze("note_from_maya.txt", "Hi! Here's everything I could find. The coffee one was a client meeting.\n");
        let decision = decide(&note, Uuid::nil(), &[], None, None);
        assert_eq!(decision.folder, "other");
        assert!(decision.needs_review);
        assert!(decision.detail.contains("reads like a note"), "{}", decision.detail);
    }

    /// What the demo promises for each shipped sample, read the way the
    /// server reads an upload: bytes → text → fields (in the client's
    /// country) → the seeded rules → keywords. No AI.
    struct Expect {
        file: &'static str,
        folder: &'static str,
        /// The folder with no rules at all.
        bare: &'static str,
        review: bool,
        amount: Option<i64>,
        date: Option<(i32, u32, u32)>,
        vendor: Option<&'static str>,
    }

    const fn e(
        file: &'static str,
        folder: &'static str,
        bare: &'static str,
        review: bool,
        amount: Option<i64>,
        date: Option<(i32, u32, u32)>,
        vendor: Option<&'static str>,
    ) -> Expect {
        Expect { file, folder, bare, review, amount, date, vendor }
    }

    const SAMPLES: &[Expect] = &[
        // Ortiz Design Studio LLC (US): the unsorted demo pile.
        e("inbox/W2_2025_Maya_Ortiz.pdf", "tax_forms", "tax_forms", false, Some(1_840_000), None, Some("Lakeview Creative Agency")),
        e("inbox/1099-NEC Brightline Media.pdf", "tax_forms", "tax_forms", false, Some(1_275_000), None, Some("Brightline Media Inc")),
        e("inbox/1099-MISC_rent_2025.pdf", "tax_forms", "tax_forms", false, Some(360_000), None, Some("Hill Country Coworking LLC")),
        e("inbox/bank_stmt_dec2025.pdf", "bank_statements", "bank_statements", false, Some(821_437), Some((2025, 12, 31)), None),
        e("inbox/Staples receipt.pdf", "expenses", "receipts", false, Some(8_640), Some((2025, 11, 2)), Some("Staples")),
        e("inbox/IMG_4471.jpg", "receipts", "receipts", true, Some(1_425), Some((2025, 12, 18)), None),
        e("inbox/Invoice_1044_Harbor_Dental.pdf", "invoices", "invoices", false, Some(480_000), Some((2025, 11, 18)), None),
        e("inbox/adobe-invoice-nov.pdf", "invoices", "invoices", true, Some(5_999), Some((2025, 11, 6)), Some("Adobe Inc")),
        e("inbox/payroll_register_Q4.pdf", "payroll", "payroll", false, Some(936_000), Some((2025, 12, 31)), None),
        e("inbox/paynorth-payout-summary-2025.pdf", "income", "income", false, Some(4_192_000), Some((2025, 12, 31)), None),
        e("inbox/retainer_deposit_harbor.pdf", "income", "income", false, Some(240_000), Some((2025, 10, 2)), None),
        e("inbox/mileage_log_2025.xlsx", "expenses", "expenses", true, Some(128_940), Some((2025, 1, 14)), None),
        e("inbox/note_from_maya.txt", "other", "other", true, None, None, None),
        // Bramble & Rye Bakery Ltd (UK).
        e("library/bramble/P60_2024-25_Eleanor_Hughes.pdf", "tax_forms", "tax_forms", false, Some(1_257_000), Some((2025, 4, 5)), Some("Bramble & Rye Bakery Ltd")),
        e("library/bramble/avon_mutual_statement_mar2025.pdf", "bank_statements", "bank_statements", false, None, Some((2025, 3, 31)), None),
        e("library/bramble/mill_lane_flour_invoice_MLF-20871.pdf", "invoices", "invoices", false, Some(128_460), Some((2025, 3, 5)), Some("Mill Lane Flour Co")),
        e("library/bramble/payroll_summary_mar2025.pdf", "payroll", "payroll", false, None, Some((2025, 3, 28)), None),
        e("library/bramble/harbourside_packaging_receipt.pdf", "receipts", "receipts", true, Some(4_680), Some((2025, 3, 7)), None),
        // North Pine Plumbing Inc. (Canada).
        e("library/northpine/T4_2025_Jordan_Reid.pdf", "tax_forms", "tax_forms", false, Some(5_824_000), None, Some("North Pine Plumbing Inc")),
        e("library/northpine/prairie_cu_statement_dec2025.pdf", "bank_statements", "bank_statements", false, None, Some((2025, 12, 31)), None),
        e("library/northpine/invoice_NP-2291_Glenmore.pdf", "invoices", "invoices", false, Some(341_250), Some((2025, 11, 20)), Some("North Pine Plumbing Inc")),
        e("library/northpine/bow_river_supply_receipt.pdf", "receipts", "receipts", true, Some(21_240), Some((2025, 10, 9)), None),
        // Saltwater Physio Pty Ltd (Australia).
        e("library/saltwater/PAYG_summary_2024-25_Lena_Marsh.pdf", "tax_forms", "tax_forms", false, Some(8_640_000), Some((2025, 7, 14)), Some("Saltwater Physio Pty Ltd")),
        e("library/saltwater/coral_coast_statement_jun2025.pdf", "bank_statements", "bank_statements", false, None, Some((2025, 6, 30)), None),
        e("library/saltwater/invoice_SP-0412_Bayside_Health.pdf", "invoices", "invoices", false, Some(38_500), Some((2025, 6, 3)), Some("Saltwater Physio Pty Ltd")),
        e("library/saltwater/reef_medical_receipt.pdf", "receipts", "receipts", true, Some(18_900), Some((2025, 5, 12)), Some("Reef Medical Supplies Pty Ltd")),
    ];

    fn seeded_rules(manifest: &serde_json::Value) -> Vec<Rule> {
        manifest["rules"]
            .as_array()
            .expect("rules")
            .iter()
            .enumerate()
            .map(|(i, r)| Rule {
                id: Uuid::from_u128(i as u128 + 1),
                client_id: None,
                name: r["name"].as_str().unwrap().into(),
                field: RuleField::parse(r["field"].as_str().unwrap()).unwrap(),
                op: RuleOp::parse(r["operator"].as_str().unwrap()).unwrap(),
                pattern: r["pattern"].as_str().unwrap().into(),
                folder_slug: r["folder"].as_str().unwrap().into(),
                priority: r["priority"].as_i64().unwrap() as i32,
                saved_search: r["savedSearch"].as_bool().unwrap(),
            })
            .collect()
    }

    #[test]
    fn every_shipped_sample_lands_where_the_demo_says() {
        let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../samples");
        let manifest: serde_json::Value =
            serde_json::from_str(&std::fs::read_to_string(root.join("manifest.json")).unwrap()).unwrap();
        let rules = seeded_rules(&manifest);
        assert_eq!(rules.len(), 3);
        let country = |code: &str| -> Option<String> {
            manifest["clients"].as_array()?.iter().find(|c| c["code"] == code)?["country"].as_str().map(str::to_string)
        };
        // Every file on disk is promised something, and the manifest names
        // every library file.
        let mut on_disk = Vec::new();
        for dir in ["inbox", "library/bramble", "library/northpine", "library/saltwater"] {
            for entry in std::fs::read_dir(root.join(dir)).unwrap() {
                on_disk.push(format!("{dir}/{}", entry.unwrap().file_name().to_string_lossy()));
            }
        }
        on_disk.sort();
        let mut promised: Vec<String> = SAMPLES.iter().map(|s| s.file.to_string()).collect();
        promised.sort();
        assert_eq!(on_disk, promised);
        let library: Vec<&str> = manifest["library"].as_array().unwrap().iter().map(|f| f["file"].as_str().unwrap()).collect();
        assert_eq!(library.len(), SAMPLES.iter().filter(|s| s.file.starts_with("library/")).count());

        let mut wrong = Vec::new();
        for want in SAMPLES {
            let name = want.file.rsplit('/').next().unwrap();
            let client = if want.file.starts_with("inbox/") { "ortiz" } else { want.file.split('/').nth(1).unwrap() };
            if want.file.starts_with("library/") {
                assert!(library.contains(&want.file), "{} is not in the manifest", want.file);
            }
            let bytes = std::fs::read(root.join(want.file)).unwrap();
            let text = crate::ingest::text_from_bytes(name, &bytes);
            let doc = crate::extract::analyze_in(name, &text, country(client).as_deref());
            let ruled = decide(&doc, Uuid::nil(), &rules, None, None);
            let bare = decide(&doc, Uuid::nil(), &[], None, None);
            let got = (
                ruled.folder.as_str(),
                bare.folder.as_str(),
                ruled.needs_review,
                ruled.amount_cents,
                ruled.doc_date,
                ruled.vendor.as_deref(),
            );
            let expected = (
                want.folder,
                want.bare,
                want.review,
                want.amount.or(ruled.amount_cents),
                want.date.and_then(|(y, m, d)| NaiveDate::from_ymd_opt(y, m, d)),
                want.vendor,
            );
            if got != expected {
                wrong.push(format!("{}\n  got  {got:?}\n  want {expected:?}\n  why  {}\n  text {text:?}", want.file, ruled.detail));
            }
            // Every reason is one plain sentence a preparer can read.
            assert!(!ruled.detail.is_empty(), "{}", ruled.detail);
        }
        assert!(wrong.is_empty(), "{} samples off:\n{}", wrong.len(), wrong.join("\n"));
    }
}
