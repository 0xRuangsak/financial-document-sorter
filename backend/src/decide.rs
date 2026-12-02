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
            return Decision {
                folder: ai.folder.clone(),
                confidence: ai.confidence.clamp(0.0, 1.0),
                source: Source::Jev,
                rule_id: None,
                rule_name: None,
                vendor,
                amount_cents: amount,
                doc_date: date,
                needs_review: taxonomy::needs_review(ai.confidence, ai.belongs_noul),
                belongs_noul: ai.belongs_noul,
                model: Some(ai.model.clone()),
                probabilities: Some(ai.probabilities.clone()),
                detail: format!("{}{image}", ai.model),
            };
        }
    }

    let hit = keywords::classify(&doc.filename, &doc.text);
    let unreadable = doc.text.trim().is_empty();
    let mut detail = match &hit.term {
        Some(term) if term == "filename tax form" => "The file name looks like a tax form.".into(),
        Some(_) if unreadable => "Vault could not read any words in this file; its name points to this folder.".into(),
        None if unreadable => "Vault could not read any words in this file, and its name does not point to a folder.".into(),
        Some(term) => format!("The file mentions “{term}”."),
        None => "Nothing in the file clearly points to a folder.".into(),
    };
    // A shop receipt is proof of payment and a business cost at once. Which
    // folder it goes in is the firm's habit, not something the words decide,
    // so Vault asks until a rule settles it for that vendor.
    let convention = hit.folder == "receipts";
    if convention {
        detail = format!(
            "{detail} A receipt can belong in Receipts or Expenses, depending on how your firm books it, so Vault asks until a rule decides."
        );
    }
    if let Some(note) = model_note {
        detail = format!("{detail} {note}");
    }
    Decision {
        folder: hit.folder,
        confidence: hit.confidence,
        source: Source::Keyword,
        rule_id: None,
        rule_name: None,
        vendor: doc.fields.vendor.clone(),
        amount_cents: doc.fields.amount_cents,
        doc_date: doc.fields.doc_date,
        needs_review: convention || taxonomy::needs_review(hit.confidence, None),
        belongs_noul: None,
        model: None,
        probabilities: None,
        detail,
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
        let doc = analyze("scan-photo-12.png", "Store receipt\nVendor: Bluebottle Coffee\nTotal: $14.25\n");
        let mut ai = ai_receipts();
        ai.vendor = Some("Bluebottle Coffee".into());
        ai.amount_cents = Some(1425);
        ai.used_image = true;
        let decision = decide(&doc, Uuid::nil(), &[], Some(&ai), None);
        assert_eq!(decision.source, Source::Jev);
        assert_eq!(decision.folder, "receipts");
        assert_eq!(decision.vendor.as_deref(), Some("Bluebottle Coffee"));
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
        let doc = analyze("studio-floorplan.xlsx", "");
        let decision = decide(&doc, Uuid::nil(), &[], None, None);
        assert!(decision.detail.contains("could not read any words"), "{}", decision.detail);
        assert!(decision.detail.contains("does not point"), "{}", decision.detail);
    }
}
