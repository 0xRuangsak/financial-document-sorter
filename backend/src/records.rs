//! A filed document as a record: what kind of document it is, the period it
//! covers, the account it belongs to, and the name Clerkbox suggests for it.
//! Everything here is worked out from what the classifier already stored
//! (file name, text, vendor, folder, date), so it never calls the network.

use chrono::{Datelike, NaiveDate};
use regex::Regex;
use std::sync::OnceLock;

#[derive(Debug, Clone, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Record {
    /// "W-2", "1099-NEC", "Bank statement", "Receipt" … or None when unsure.
    pub doc_type: Option<&'static str>,
    /// "2025", "2024-25", "2025-12" or "2025-11-02": the year or period covered.
    pub period: Option<String>,
    /// The last four digits of a bank or card account, when the text shows them.
    pub account_last4: Option<String>,
    /// Who issued it: the vendor found by the classifier, else the bank,
    /// credit union or payroll provider named at the top of the page.
    pub payer: Option<String>,
    /// `2025_W2_LakeviewCreativeAgency.pdf`: period, type, payer, extension.
    pub suggested_name: String,
}

/// What Clerkbox knows about a stored document, to build its record.
pub struct Source<'a> {
    pub filename: &'a str,
    pub text: &'a str,
    pub vendor: Option<&'a str>,
    pub folder: &'a str,
    pub doc_date: Option<NaiveDate>,
    /// The client's tax year, the last fallback for a year-end form's period.
    pub tax_year: Option<i32>,
}

pub fn record(src: &Source) -> Record {
    let doc_type = doc_type(src.filename, src.text, src.folder);
    let period = period(doc_type, src);
    let payer = src
        .vendor
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .map(str::to_string)
        .or_else(|| institution(src.text));
    Record {
        doc_type,
        account_last4: account_last4(src.text),
        suggested_name: suggested_name(period.as_deref(), doc_type, payer.as_deref(), src.filename),
        payer,
        period,
    }
}

/// "Lone Star Community Bank", "Ledgerly Payroll": a short line near the top
/// that names a bank, credit union, building society or payroll provider.
pub fn institution(text: &str) -> Option<String> {
    static RE: OnceLock<Regex> = OnceLock::new();
    let re = RE.get_or_init(|| Regex::new(r"(?i)\b(bank|credit union|building society|payroll)\b").unwrap());
    static NOT: OnceLock<Regex> = OnceLock::new();
    let not = NOT.get_or_init(|| Regex::new(r"(?i)statement|register|summary|account|questions|call|visit|\d{3}").unwrap());
    text.lines()
        .take(12)
        .map(str::trim)
        .find(|line| line.len() >= 4 && line.len() <= 60 && re.is_match(line) && !not.is_match(line))
        .map(|line| {
            // A logo's initials ("LS") can sit on the same line as the name.
            static LOGO: OnceLock<Regex> = OnceLock::new();
            let logo = LOGO.get_or_init(|| Regex::new(r"^[A-Z]{1,3}\s+([A-Z][a-z].*)$").unwrap());
            logo.captures(line).map(|cap| cap[1].to_string()).unwrap_or_else(|| line.to_string())
        })
}

/// Forms are matched before generic words: a W-2 also says "wages", a bank
/// statement also lists receipts. The folder decides between an invoice and
/// a receipt only when the text does not.
pub fn doc_type(filename: &str, text: &str, folder: &str) -> Option<&'static str> {
    let name = filename.to_lowercase();
    let body = text.to_lowercase();
    let blob = format!("{name}\n{body}");
    let has = |needle: &str| blob.contains(needle);
    let named = |re: &Regex| re.is_match(&name);

    static W2: OnceLock<Regex> = OnceLock::new();
    let w2 = W2.get_or_init(|| Regex::new(r"(^|[^a-z0-9])w-?2([^a-z0-9]|$)").unwrap());
    static T4: OnceLock<Regex> = OnceLock::new();
    let t4 = T4.get_or_init(|| Regex::new(r"(^|[^a-z0-9])t4([^a-z0-9]|$)").unwrap());

    if has("1099-nec") {
        return Some("1099-NEC");
    }
    if has("1099-misc") {
        return Some("1099-MISC");
    }
    if has("1099-int") {
        return Some("1099-INT");
    }
    if has("1099-k") {
        return Some("1099-K");
    }
    if named(w2) || has("form w-2") || has("wage and tax statement") {
        return Some("W-2");
    }
    if has("p60") {
        return Some("P60");
    }
    if has("p45") {
        return Some("P45");
    }
    if has("t4a") {
        return Some("T4A");
    }
    if named(t4) || has("statement of remuneration paid") {
        return Some("T4");
    }
    if has("payg payment summary") || has("payg summary") {
        return Some("PAYG summary");
    }
    if has("engagement letter") {
        return Some("Engagement letter");
    }
    if has("passport") || has("driver's license") || has("driver licence") || has("driver's licence") {
        return Some("Photo ID");
    }
    if has("payroll register") {
        return Some("Payroll register");
    }
    if has("payroll summary") || has("payslip") || has("pay stub") || has("pay slip") {
        return Some("Payroll summary");
    }
    if has("mileage log") || has("mileage_log") {
        return Some("Mileage log");
    }
    if folder == "bank_statements" || (has("statement") && (has("bank") || has("credit union") || has("account"))) {
        return Some("Bank statement");
    }
    if has("payout") {
        return Some("Payout summary");
    }
    let receipt = has("receipt");
    let invoice = has("invoice");
    match (receipt, invoice) {
        (true, false) => return Some("Receipt"),
        (false, true) => return Some("Invoice"),
        (true, true) => return Some(if folder == "invoices" { "Invoice" } else { "Receipt" }),
        _ => {}
    }
    if has("payment received") || has("retainer") || has("deposit") {
        return Some("Payment received");
    }
    match folder {
        "receipts" => Some("Receipt"),
        "invoices" => Some("Invoice"),
        "payroll" => Some("Payroll summary"),
        "tax_forms" => Some("Tax form"),
        _ => None,
    }
}

/// Year-end forms are named for their tax year; statements and payroll for
/// their month; receipts and invoices for their day.
fn period(doc_type: Option<&'static str>, src: &Source) -> Option<String> {
    let annual = matches!(
        doc_type,
        Some("W-2" | "1099-NEC" | "1099-MISC" | "1099-INT" | "1099-K" | "P60" | "P45" | "T4" | "T4A" | "PAYG summary" | "Tax form" | "Payout summary" | "Mileage log" | "Engagement letter")
    );
    if annual {
        return tax_year_in(src.filename)
            .or_else(|| tax_year_in(src.text))
            .or_else(|| src.tax_year.map(|y| y.to_string()))
            .or_else(|| src.doc_date.map(|d| d.year().to_string()));
    }
    let date = src.doc_date?;
    Some(match doc_type {
        Some("Bank statement" | "Payroll summary" | "Payroll register") => format!("{:04}-{:02}", date.year(), date.month()),
        _ => date.format("%Y-%m-%d").to_string(),
    })
}

/// "2024-25" (a UK or Australian tax year) or a plain year between 2000 and 2099.
fn tax_year_in(text: &str) -> Option<String> {
    static SPLIT: OnceLock<Regex> = OnceLock::new();
    let split = SPLIT.get_or_init(|| Regex::new(r"(?:^|[^0-9])(20\d\d)\s*[-–/]\s*(\d\d)(?:[^0-9]|$)").unwrap());
    if let Some(cap) = split.captures(text) {
        let first: u32 = cap[1].parse().ok()?;
        let second: u32 = cap[2].parse().ok()?;
        if (first + 1) % 100 == second {
            return Some(format!("{}-{}", &cap[1], &cap[2]));
        }
    }
    static YEAR: OnceLock<Regex> = OnceLock::new();
    let year = YEAR.get_or_init(|| Regex::new(r"(?:^|[^0-9])(20\d\d)(?:[^0-9]|$)").unwrap());
    year.captures(text).map(|cap| cap[1].to_string())
}

/// "...6612", "****6612", "xxxx6612", "ending in 6612": the account's last four.
pub fn account_last4(text: &str) -> Option<String> {
    static RE: OnceLock<Regex> = OnceLock::new();
    let re = RE.get_or_init(|| {
        Regex::new(r"(?i)(?:\.{3,}|…|\*{2,}|x{3,}|•{2,}|ending(?:\s+in)?\s*)\s?(\d{4})\b").unwrap()
    });
    re.captures(text).map(|cap| cap[1].to_string())
}

/// `LakeviewCreativeAgency` from "Lakeview Creative Agency, LLC".
fn payer_slug(vendor: &str) -> String {
    const SUFFIXES: &[&str] = &["llc", "inc", "ltd", "pty", "co", "corp", "plc", "limited", "company"];
    vendor
        .split(|c: char| !c.is_ascii_alphanumeric() && c != '&')
        .filter(|w| !w.is_empty() && *w != "&" && !SUFFIXES.contains(&w.to_ascii_lowercase().as_str()))
        .map(|w| {
            let mut chars = w.chars();
            match chars.next() {
                Some(first) => first.to_ascii_uppercase().to_string() + chars.as_str(),
                None => String::new(),
            }
        })
        .collect::<String>()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .take(40)
        .collect()
}

/// "W2", "1099-NEC", "BankStatement": the type as a file-name word.
fn type_slug(doc_type: &str) -> String {
    if doc_type.starts_with("1099") {
        return doc_type.to_string();
    }
    doc_type
        .split([' ', '-'])
        .filter(|w| !w.is_empty())
        .map(|w| {
            let mut chars = w.chars();
            chars.next().map(|f| f.to_ascii_uppercase().to_string() + chars.as_str()).unwrap_or_default()
        })
        .collect()
}

pub fn suggested_name(period: Option<&str>, doc_type: Option<&str>, vendor: Option<&str>, original: &str) -> String {
    let ext = original
        .rsplit_once('.')
        .map(|(_, ext)| ext.to_ascii_lowercase())
        .filter(|ext| !ext.is_empty() && ext.len() <= 5 && ext.chars().all(|c| c.is_ascii_alphanumeric()));
    let mut parts: Vec<String> = Vec::new();
    if let Some(period) = period {
        parts.push(period.to_string());
    }
    if let Some(doc_type) = doc_type {
        parts.push(type_slug(doc_type));
    }
    if let Some(payer) = vendor.map(payer_slug).filter(|p| !p.is_empty()) {
        parts.push(payer);
    }
    if parts.len() < 2 {
        // Not enough to say anything better than the client's own name.
        return original.to_string();
    }
    match ext {
        Some(ext) => format!("{}.{}", parts.join("_"), ext),
        None => parts.join("_"),
    }
}

/// Where one item on a client's request list stands.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ChecklistStatus {
    Received,
    NeedsReview,
    Missing,
}

/// One document as the checklist sees it.
pub struct Arrival<'a> {
    pub doc_type: Option<&'a str>,
    pub filed: bool,
    pub needs_review: bool,
}

/// Missing when nothing of that type has arrived; Needs review when any copy
/// is still in the inbox or flagged; Received otherwise.
pub fn checklist_status(item_type: &str, arrivals: &[Arrival]) -> ChecklistStatus {
    let matching: Vec<&Arrival> = arrivals.iter().filter(|a| a.doc_type == Some(item_type)).collect();
    if matching.is_empty() {
        ChecklistStatus::Missing
    } else if matching.iter().any(|a| !a.filed || a.needs_review) {
        ChecklistStatus::NeedsReview
    } else {
        ChecklistStatus::Received
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn src<'a>(filename: &'a str, text: &'a str, vendor: Option<&'a str>, folder: &'a str, date: Option<NaiveDate>) -> Source<'a> {
        Source { filename, text, vendor, folder, doc_date: date, tax_year: None }
    }

    #[test]
    fn forms_are_typed_before_generic_words() {
        assert_eq!(doc_type("W2_2025_Maya_Ortiz.pdf", "Wage and Tax Statement 2025", "tax_forms"), Some("W-2"));
        assert_eq!(doc_type("1099-NEC Brightline Media.pdf", "", "tax_forms"), Some("1099-NEC"));
        assert_eq!(doc_type("P60_2024-25_Eleanor_Hughes.pdf", "P60 End of Year Certificate", "tax_forms"), Some("P60"));
        assert_eq!(doc_type("T4_2025_Jordan_Reid.pdf", "Canada Revenue Agency", "tax_forms"), Some("T4"));
        assert_eq!(doc_type("x.pdf", "PAYG payment summary - individual non-business", "tax_forms"), Some("PAYG summary"));
        assert_eq!(doc_type("bank_stmt_dec2025.pdf", "Lone Star Community Bank\nBusiness Checking Statement", "bank_statements"), Some("Bank statement"));
        assert_eq!(doc_type("payroll_register_Q4.pdf", "Payroll Register", "payroll"), Some("Payroll register"));
        assert_eq!(doc_type("mileage_log_2025.xlsx", "Mileage log 2025", "expenses"), Some("Mileage log"));
        assert_eq!(doc_type("Staples receipt.pdf", "STAPLES store receipt", "expenses"), Some("Receipt"));
        assert_eq!(doc_type("adobe-invoice-nov.pdf", "Invoice paid", "invoices"), Some("Invoice"));
        assert_eq!(doc_type("note_from_maya.txt", "Hi! Here's everything", "other"), None);
    }

    #[test]
    fn last_four_digits_of_an_account() {
        assert_eq!(account_last4("Account: Business Checking ...6612").as_deref(), Some("6612"));
        assert_eq!(account_last4("Visa ending in 4242").as_deref(), Some("4242"));
        assert_eq!(account_last4("Card ****1234").as_deref(), Some("1234"));
        assert_eq!(account_last4("Total $86.40"), None);
    }

    #[test]
    fn suggested_names_read_period_type_payer() {
        let date = NaiveDate::from_ymd_opt(2025, 12, 31);
        let w2 = record(&src("W2_2025_Maya_Ortiz.pdf", "Form W-2", Some("Lakeview Creative Agency, LLC"), "tax_forms", None));
        assert_eq!(w2.suggested_name, "2025_W2_LakeviewCreativeAgency.pdf");
        let nec = record(&src("1099-NEC Brightline Media.pdf", "Form 1099-NEC  For calendar year 2025", Some("Brightline Media Inc."), "tax_forms", None));
        assert_eq!(nec.suggested_name, "2025_1099-NEC_BrightlineMedia.pdf");
        let bank = record(&src("bank_stmt_dec2025.pdf", "Business Checking Statement ...6612", Some("Lone Star Community Bank"), "bank_statements", date));
        assert_eq!(bank.suggested_name, "2025-12_BankStatement_LoneStarCommunityBank.pdf");
        assert_eq!(bank.account_last4.as_deref(), Some("6612"));
        let p60 = record(&src("P60_2024-25_Eleanor_Hughes.pdf", "P60", Some("Bramble & Rye Bakery Ltd"), "tax_forms", None));
        assert_eq!(p60.period.as_deref(), Some("2024-25"));
        assert_eq!(p60.suggested_name, "2024-25_P60_BrambleRyeBakery.pdf");
        let staples = record(&src("Staples receipt.pdf", "receipt", Some("Staples"), "expenses", NaiveDate::from_ymd_opt(2025, 11, 2)));
        assert_eq!(staples.suggested_name, "2025-11-02_Receipt_Staples.pdf");
    }

    #[test]
    fn every_ortiz_sample_gets_a_type_and_a_name() {
        let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../samples/inbox");
        let want: &[(&str, Option<&str>, &str)] = &[
            ("W2_2025_Maya_Ortiz.pdf", Some("W-2"), "2025_W2_LakeviewCreativeAgency.pdf"),
            ("1099-NEC Brightline Media.pdf", Some("1099-NEC"), "2025_1099-NEC_BrightlineMedia.pdf"),
            ("1099-MISC_rent_2025.pdf", Some("1099-MISC"), "2025_1099-MISC_HillCountryCoworking.pdf"),
            ("bank_stmt_dec2025.pdf", Some("Bank statement"), "2025-12_BankStatement_LoneStarCommunityBank.pdf"),
            ("Staples receipt.pdf", Some("Receipt"), "2025-11-02_Receipt_Staples.pdf"),
            ("IMG_4471.jpg", Some("Receipt"), "2025-12-18_Receipt"),
            ("adobe-invoice-nov.pdf", Some("Invoice"), "2025-11-06_Invoice_Adobe.pdf"),
            ("payroll_register_Q4.pdf", Some("Payroll register"), "2025-12_PayrollRegister_LedgerlyPayroll.pdf"),
            ("mileage_log_2025.xlsx", Some("Mileage log"), "2025_MileageLog"),
            ("note_from_maya.txt", None, "note_from_maya.txt"),
        ];
        let mut wrong = Vec::new();
        for (file, ty, name) in want {
            let bytes = std::fs::read(root.join(file)).unwrap();
            let text = crate::ingest::text_from_bytes(file, &bytes);
            let doc = crate::extract::analyze_in(file, &text, Some("US"));
            let folder = crate::decide::decide(&doc, uuid::Uuid::nil(), &[], None, None).folder;
            let rec = record(&Source {
                filename: file,
                text: &text,
                vendor: doc.fields.vendor.as_deref(),
                folder: &folder,
                doc_date: doc.fields.doc_date,
                tax_year: Some(2025),
            });
            if rec.doc_type != *ty || !rec.suggested_name.starts_with(name) {
                wrong.push(format!("{file}: {:?} {} (payer {:?})", rec.doc_type, rec.suggested_name, rec.payer));
            }
        }
        assert!(wrong.is_empty(), "{}", wrong.join("\n"));
    }

    #[test]
    fn a_year_end_form_falls_back_to_the_clients_tax_year() {
        let mut source = src("scan.pdf", "Form 1099-INT", Some("Lone Star Community Bank"), "tax_forms", None);
        source.tax_year = Some(2025);
        assert_eq!(record(&source).suggested_name, "2025_1099-INT_LoneStarCommunityBank.pdf");
    }

    #[test]
    fn a_file_with_too_little_to_go_on_keeps_its_name() {
        let note = record(&src("note_from_maya.txt", "Hi", None, "other", None));
        assert_eq!(note.suggested_name, "note_from_maya.txt");
    }

    #[test]
    fn checklist_items_are_missing_waiting_or_received() {
        let filed = Arrival { doc_type: Some("W-2"), filed: true, needs_review: false };
        let flagged = Arrival { doc_type: Some("Receipt"), filed: true, needs_review: true };
        let clean_receipt = Arrival { doc_type: Some("Receipt"), filed: true, needs_review: false };
        let waiting = Arrival { doc_type: Some("1099-NEC"), filed: false, needs_review: false };
        let all = [filed, flagged, clean_receipt, waiting];
        assert_eq!(checklist_status("W-2", &all), ChecklistStatus::Received);
        assert_eq!(checklist_status("Receipt", &all), ChecklistStatus::NeedsReview);
        assert_eq!(checklist_status("1099-NEC", &all), ChecklistStatus::NeedsReview);
        assert_eq!(checklist_status("1099-INT", &all), ChecklistStatus::Missing);
    }
}
