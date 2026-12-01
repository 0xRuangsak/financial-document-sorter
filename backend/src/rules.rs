//! Preparer rules. They are ordinary pattern matches, sorted by priority,
//! and the first hit wins. Callers must consult them before asking Jev.

use crate::extract::DocText;
use regex::Regex;
use uuid::Uuid;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RuleField {
    Vendor,
    Filename,
    Text,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RuleOp {
    Contains,
    Matches,
}

#[derive(Debug, Clone)]
pub struct Rule {
    pub id: Uuid,
    pub client_id: Option<Uuid>,
    pub name: String,
    pub field: RuleField,
    pub op: RuleOp,
    pub pattern: String,
    pub folder_slug: String,
    pub priority: i32,
    pub saved_search: bool,
}

impl RuleField {
    pub fn parse(raw: &str) -> Option<Self> {
        Some(match raw {
            "vendor" => Self::Vendor,
            "filename" => Self::Filename,
            "text" => Self::Text,
            _ => return None,
        })
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Vendor => "vendor",
            Self::Filename => "filename",
            Self::Text => "text",
        }
    }
}

impl RuleOp {
    pub fn parse(raw: &str) -> Option<Self> {
        Some(match raw {
            "contains" => Self::Contains,
            "matches" => Self::Matches,
            _ => return None,
        })
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Contains => "contains",
            Self::Matches => "matches",
        }
    }
}

pub fn validate_pattern(op: RuleOp, pattern: &str) -> Result<(), String> {
    let trimmed = pattern.trim();
    if trimmed.is_empty() {
        return Err("Pattern is empty".into());
    }
    if trimmed.len() > 200 {
        return Err("Pattern is longer than 200 characters".into());
    }
    if op == RuleOp::Matches {
        Regex::new(trimmed).map_err(|e| format!("That pattern is not a valid regular expression ({e})"))?;
    }
    Ok(())
}

pub fn first_match<'a>(rules: &'a [Rule], client_id: Uuid, doc: &DocText) -> Option<&'a Rule> {
    let mut applicable: Vec<&Rule> = rules
        .iter()
        .filter(|r| r.client_id.is_none() || r.client_id == Some(client_id))
        .collect();
    applicable.sort_by(|a, b| {
        b.priority
            .cmp(&a.priority)
            .then_with(|| a.name.cmp(&b.name))
            .then_with(|| a.id.cmp(&b.id))
    });
    applicable.into_iter().find(|rule| rule_matches(rule, doc))
}

pub fn rule_matches(rule: &Rule, doc: &DocText) -> bool {
    let hay = match rule.field {
        RuleField::Filename => doc.filename.as_str(),
        RuleField::Text => doc.text.as_str(),
        RuleField::Vendor => doc
            .fields
            .vendor
            .as_deref()
            .unwrap_or(doc.text.as_str()),
    };
    match rule.op {
        RuleOp::Contains => hay.to_lowercase().contains(&rule.pattern.to_lowercase()),
        RuleOp::Matches => match Regex::new(&rule.pattern) {
            Ok(re) => re.is_match(hay),
            Err(_) => false,
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::extract::analyze;

    fn rule(
        id: u128,
        priority: i32,
        field: RuleField,
        op: RuleOp,
        pattern: &str,
        folder: &str,
    ) -> Rule {
        Rule {
            id: Uuid::from_u128(id),
            client_id: None,
            name: format!("rule-{id}"),
            field,
            op,
            pattern: pattern.into(),
            folder_slug: folder.into(),
            priority,
            saved_search: false,
        }
    }

    #[test]
    fn higher_priority_vendor_rule_beats_a_text_rule() {
        let doc = analyze(
            "staples-store-slip.pdf",
            "Store receipt\nVendor: Staples\nTotal: $86.40\n",
        );
        let rules = vec![
            rule(1, 10, RuleField::Text, RuleOp::Contains, "receipt", "receipts"),
            rule(2, 300, RuleField::Vendor, RuleOp::Contains, "Staples", "expenses"),
        ];
        let hit = first_match(&rules, Uuid::nil(), &doc).unwrap();
        assert_eq!(hit.folder_slug, "expenses");
        assert_eq!(hit.id, Uuid::from_u128(2));
    }

    #[test]
    fn filename_regex_matches_tax_forms_only() {
        let rules = vec![rule(
            1,
            250,
            RuleField::Filename,
            RuleOp::Matches,
            r"(?i)(^|[^a-z0-9])(w-?2|1099|1040)([^a-z0-9]|$)",
            "tax_forms",
        )];
        let w2 = analyze("form-w2-2025.pdf", "wages");
        let scan = analyze("scan-photo-12.png", "receipt");
        assert!(rule_matches(&rules[0], &w2));
        assert!(!rule_matches(&rules[0], &scan));
        assert_eq!(
            first_match(&rules, Uuid::nil(), &w2).unwrap().folder_slug,
            "tax_forms"
        );
    }

    #[test]
    fn client_rule_does_not_apply_to_another_client() {
        let doc = analyze("note.pdf", "payroll register");
        let mut rule = rule(1, 200, RuleField::Text, RuleOp::Contains, "payroll register", "payroll");
        rule.client_id = Some(Uuid::from_u128(9));
        assert!(first_match(&[rule.clone()], Uuid::from_u128(9), &doc).is_some());
        assert!(first_match(&[rule], Uuid::from_u128(8), &doc).is_none());
    }

    #[test]
    fn broken_regex_does_not_match() {
        let doc = analyze("a.pdf", "hello");
        let rule = rule(1, 1, RuleField::Text, RuleOp::Matches, "(", "other");
        assert!(!rule_matches(&rule, &doc));
        assert!(validate_pattern(RuleOp::Matches, "(").is_err());
        assert!(validate_pattern(RuleOp::Contains, "Staples").is_ok());
    }
}
