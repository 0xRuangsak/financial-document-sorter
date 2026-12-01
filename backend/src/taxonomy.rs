//! Work-folder taxonomy for an accounting firm at year end.
//!
//! Invoices and receipts are split on purpose: an invoice asks to be paid,
//! a receipt proves something was paid. Expenses is the firm's cost folder
//! and is where a rule can send a receipt the firm does not want left in
//! Receipts (the Staples example).

pub const REVIEW_CONFIDENCE: f32 = 0.72;

/// Where a file waits before it is sorted. Not a work folder: nothing is ever
/// moved *to* the inbox, and rules and the model never answer with it.
pub const INBOX: &str = "inbox";

pub struct Folder {
    pub slug: &'static str,
    pub name: &'static str,
    /// One plain line for people. `criteria` below is written for the model.
    pub description: &'static str,
    pub criteria: &'static str,
}

pub const FOLDERS: &[Folder] = &[
    Folder {
        slug: "income",
        name: "Income",
        description: "Money the client received: sales, deposits, retainers.",
        criteria: "Money the client earned: sales summaries, deposits, retainers, and payments received. Not a document that asks someone to pay.",
    },
    Folder {
        slug: "expenses",
        name: "Expenses",
        description: "Business costs: bills, expense reports, and anything a rule sends here.",
        criteria: "Costs of running the business filed as expenses or reimbursements, including supplier bills the firm wants in the cost folder. Not a simple store receipt and not a tax form.",
    },
    Folder {
        slug: "payroll",
        name: "Payroll",
        description: "Pay stubs, payroll registers, and wage records.",
        criteria: "Pay stubs, wage statements, and payroll registers for people the client pays.",
    },
    Folder {
        slug: "bank_statements",
        name: "Bank Statements",
        description: "Bank and card statements.",
        criteria: "Periodic statements or transaction listings from a bank or card account.",
    },
    Folder {
        slug: "tax_forms",
        name: "Tax Forms",
        description: "Government tax forms such as a W-2, 1099, or 1040.",
        criteria: "Official government tax forms such as a W-2, 1099, or 1040.",
    },
    Folder {
        slug: "invoices",
        name: "Invoices",
        description: "Invoices that ask to be paid, sent or received.",
        criteria: "Invoices that request payment, including sales invoices the client issued.",
    },
    Folder {
        slug: "receipts",
        name: "Receipts",
        description: "Proof something was already paid: store, cafe, and card receipts.",
        criteria: "Proof a purchase was already paid: a store receipt, cafe slip, or card receipt.",
    },
    Folder {
        slug: "other",
        name: "Other",
        description: "Anything that fits none of the folders above.",
        criteria: "None of the work folders above fit.",
    },
];

pub fn is_folder(slug: &str) -> bool {
    FOLDERS.iter().any(|f| f.slug == slug)
}

/// A folder a document list can be filtered to: any work folder, or the inbox.
pub fn is_listable(slug: &str) -> bool {
    slug == INBOX || is_folder(slug)
}

pub fn folder_name(slug: &str) -> Option<&'static str> {
    FOLDERS.iter().find(|f| f.slug == slug).map(|f| f.name)
}

pub fn needs_review(confidence: f32, belongs_noul: Option<f32>) -> bool {
    if confidence < REVIEW_CONFIDENCE {
        return true;
    }
    if let Some(p) = belongs_noul {
        if p < 0.35 && confidence < 0.9 {
            return true;
        }
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn inbox_is_listable_but_not_a_work_folder() {
        assert!(is_listable(INBOX));
        assert!(is_listable("receipts"));
        assert!(!is_folder(INBOX));
        assert!(!is_listable("downloads"));
    }

    #[test]
    fn review_flags_low_confidence_only() {
        assert!(needs_review(0.5, None));
        assert!(!needs_review(0.98, Some(0.45)));
        assert!(needs_review(0.8, Some(0.2)));
        assert!(!needs_review(0.95, Some(0.2)));
    }
}
