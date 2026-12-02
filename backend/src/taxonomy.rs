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
        description: "Money the client received: sales and payout summaries, deposits, retainers.",
        criteria: "Money the client earned: sales summaries, card or platform payout summaries, deposits, retainers, and payments received. Not a document that asks someone to pay, and not a tax form that reports income (a 1099, P60, T4 or PAYG summary goes in Tax Forms).",
    },
    Folder {
        slug: "expenses",
        name: "Expenses",
        description: "Business costs: expense reports and claims, mileage logs, and anything a rule sends here.",
        criteria: "Costs of running the business filed as expenses: expense reports and claims, reimbursements, mileage or vehicle logs, and supplier bills or receipts the firm wants in the cost folder. Not a simple store receipt and not a tax form.",
    },
    Folder {
        slug: "payroll",
        name: "Payroll",
        description: "Payroll registers and summaries, payslips and pay stubs.",
        criteria: "Payroll records for people the client pays: payroll registers and summaries, payslips and pay stubs, and PAYE, superannuation, CPP or EI workings. Not a year-end tax slip such as a W-2, P60, T4 or PAYG payment summary, which goes in Tax Forms.",
    },
    Folder {
        slug: "bank_statements",
        name: "Bank Statements",
        description: "Bank, credit union, and card statements.",
        criteria: "Periodic statements or transaction listings from a bank, building society, credit union or card account, with an opening and closing balance.",
    },
    Folder {
        slug: "tax_forms",
        name: "Tax Forms",
        description: "Tax forms and slips: W-2, 1099, 1040, P60, P45, P11D, T4, T4A, T5, PAYG payment summary or income statement.",
        criteria: "Official tax forms and year-end slips from the US (W-2, 1099-NEC, 1099-MISC, 1099-K, 1040), the UK (P60, P45, P11D, Self Assessment, SA302), Canada (T4, T4A, T5, notice of assessment) and Australia (PAYG payment summary, ATO income statement).",
    },
    Folder {
        slug: "invoices",
        name: "Invoices",
        description: "Invoices that ask to be paid, sent or received, including VAT, GST and tax invoices.",
        criteria: "Invoices that request payment, sent or received, including sales invoices the client issued and VAT, GST/HST or tax invoices. Not an invoice already marked paid when the firm files those as receipts.",
    },
    Folder {
        slug: "receipts",
        name: "Receipts",
        description: "Proof something was already paid: store, cafe, and card receipts.",
        criteria: "Proof a purchase was already paid: a store or till receipt, a cafe slip, a card or EFTPOS receipt, including a phone photo of one.",
    },
    Folder {
        slug: "other",
        name: "Other",
        description: "Anything that fits none of the other folders.",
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
