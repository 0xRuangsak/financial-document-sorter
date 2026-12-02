//! Deterministic folder guess used when no rule matches and Jev is absent
//! or unreachable. Phrases cover US, UK, Canadian and Australian documents
//! and are checked from most specific to least: strong phrases first, then
//! weak ones (a tax office's name, a bank's sort code) that only say where a
//! document probably belongs. Phrases match whole words only.

use regex::Regex;
use std::sync::OnceLock;

#[derive(Debug, Clone, PartialEq)]
pub struct KeywordHit {
    pub folder: String,
    pub confidence: f32,
    pub term: Option<String>,
    /// Why the guess should be checked, as a clause that follows "but"
    /// ("it is marked paid, so it may belong in Receipts or Expenses").
    pub doubt: Option<String>,
}

struct Row {
    phrases: &'static [&'static str],
    folder: &'static str,
    confidence: f32,
    doubt: Option<&'static str>,
}

const WEAK_DOUBT: &str = "that word alone is a weak sign, so check it";

/// Checked in order; the first phrase found decides.
const TABLE: &[Row] = &[
    Row {
        phrases: &[
            // US
            "form w-2",
            "form w2",
            "wage and tax statement",
            "form 1099-nec",
            "1099-nec",
            "1099-misc",
            "1099-k",
            "1099-int",
            "1099-div",
            "1099-b",
            "form 1098",
            "form 1040",
            "schedule k-1",
            // UK
            "p60 end of year certificate",
            "p60",
            "p45",
            "p11d",
            "sa302",
            "self assessment tax return",
            "tax year overview",
            // Canada
            "t4 statement of remuneration",
            "statement of remuneration paid",
            "t4a",
            "t5 statement of investment income",
            "notice of assessment",
            "notice of reassessment",
            // Australia
            "payg payment summary",
            "payment summary - individual non-business",
            "ato income statement",
        ],
        folder: "tax_forms",
        confidence: 0.92,
        doubt: None,
    },
    // Before payroll and income: a statement lists wages and deposits.
    Row {
        phrases: &[
            "bank statement",
            "account statement",
            "statement of account",
            "card statement",
            "credit card statement",
            "statement period",
            "opening balance",
            "closing balance",
            "beginning balance",
            "ending balance",
            "balance brought forward",
            "transaction listing",
        ],
        folder: "bank_statements",
        confidence: 0.88,
        doubt: None,
    },
    Row {
        phrases: &[
            "payroll register",
            "payroll summary",
            "payroll journal",
            "payslip",
            "pay slip",
            "pay stub",
            "paystub",
            "pay advice",
            "earnings statement",
            "gross pay",
            "employer nic",
            "employer's nic",
            "national insurance contributions",
            "paye",
            "superannuation guarantee",
            "super guarantee",
            "cpp contributions",
            "ei premiums",
        ],
        folder: "payroll",
        confidence: 0.88,
        doubt: None,
    },
    Row {
        phrases: &[
            "tax invoice",
            "vat invoice",
            "invoice",
            "amount due",
            "balance due",
            "bill to",
            "billed to",
            "payment due",
            "gst/hst",
            "please remit",
        ],
        folder: "invoices",
        confidence: 0.84,
        doubt: None,
    },
    Row {
        phrases: &[
            "receipt",
            "card slip",
            "customer copy",
            "thank you for your purchase",
            "thank you for shopping",
            "eftpos",
            "amount paid",
            "paid in full",
        ],
        folder: "receipts",
        confidence: 0.82,
        doubt: None,
    },
    Row {
        phrases: &["mileage log", "logbook", "log book", "trip log"],
        folder: "expenses",
        confidence: 0.62,
        doubt: Some("it is the client's own log, so check the business miles"),
    },
    Row {
        phrases: &["expense report", "expense claim", "reimbursement", "mileage claim", "petty cash"],
        folder: "expenses",
        confidence: 0.84,
        doubt: None,
    },
    Row {
        phrases: &[
            "payout summary",
            "payouts summary",
            "total payouts",
            "payment received",
            "deposit received",
            "retainer received",
            "retainer",
            "sales summary",
            "sales report",
            "revenue summary",
            "remittance advice",
        ],
        folder: "income",
        confidence: 0.86,
        doubt: None,
    },
    // Weak signs: a name that also turns up on statements and letters.
    Row {
        phrases: &[
            "internal revenue service",
            "irs",
            "hmrc",
            "self assessment",
            "canada revenue agency",
            "cra",
            "australian taxation office",
            "ato",
            "income statement",
        ],
        folder: "tax_forms",
        confidence: 0.68,
        doubt: Some(WEAK_DOUBT),
    },
    Row {
        phrases: &["sort code", "bsb", "credit union", "iban", "routing number"],
        folder: "bank_statements",
        confidence: 0.68,
        doubt: Some(WEAK_DOUBT),
    },
];

pub fn classify(filename: &str, text: &str) -> KeywordHit {
    if filename_tax(filename) {
        return KeywordHit {
            folder: "tax_forms".into(),
            confidence: 0.9,
            term: Some("filename tax form".into()),
            doubt: None,
        };
    }
    let blob = format!("{}\n{text}", filename.replace('_', " ")).to_lowercase();
    for row in TABLE {
        for phrase in row.phrases {
            if !has_phrase(&blob, phrase) {
                continue;
            }
            let mut hit = KeywordHit {
                folder: row.folder.to_string(),
                confidence: row.confidence,
                term: Some((*phrase).to_string()),
                doubt: row.doubt.map(str::to_string),
            };
            // An invoice that says it was paid is proof of payment too.
            if row.folder == "invoices" && marked_paid(&blob) {
                hit.confidence = 0.6;
                hit.doubt = Some("it is marked paid, so it may belong in Receipts or Expenses".into());
            }
            return hit;
        }
    }
    KeywordHit {
        folder: "other".into(),
        confidence: 0.35,
        term: None,
        doubt: None,
    }
}

/// `phrase` in `blob` as whole words: "ato" is not found in "tomato".
fn has_phrase(blob: &str, phrase: &str) -> bool {
    blob.match_indices(phrase).any(|(at, _)| {
        let before = blob[..at].chars().next_back();
        let after = blob[at + phrase.len()..].chars().next();
        !before.is_some_and(char::is_alphanumeric) && !after.is_some_and(char::is_alphanumeric)
    })
}

fn marked_paid(blob: &str) -> bool {
    static RE: OnceLock<Regex> = OnceLock::new();
    let re = RE.get_or_init(|| Regex::new(r"\bpaid\b|\bamount paid\b|\bpayment received\b").unwrap());
    re.find_iter(blob).any(|m| !blob[..m.start()].ends_with("un"))
}

/// The same file-name pattern as the seeded "Tax forms by filename" rule.
fn filename_tax(filename: &str) -> bool {
    static RE: OnceLock<Regex> = OnceLock::new();
    let re = RE.get_or_init(|| {
        Regex::new(r"(?i)(^|[^a-z0-9])(w-?2|1099(-nec|-misc)?|1040|p60|p45|p11d|t4a?|t5|payg)([^a-z0-9]|$)").unwrap()
    });
    re.is_match(filename)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn staples_receipt_is_a_receipt_without_a_rule() {
        let text = "STAPLES\nCustomer receipt\nStore: Staples #0417\nTotal $86.40\n";
        let hit = classify("Staples receipt.pdf", text);
        assert_eq!(hit.folder, "receipts");
        assert!(hit.doubt.is_none());
    }

    #[test]
    fn tax_forms_from_each_country() {
        let cases = [
            ("scan1.pdf", "Form W-2 Wage and Tax Statement 2025"),
            ("scan2.pdf", "Form 1099-NEC Nonemployee Compensation"),
            ("scan3.pdf", "Form 1099-MISC Miscellaneous Information"),
            ("scan4.pdf", "Form 1099-K Payment Card and Third Party Network Transactions"),
            ("scan5.pdf", "P60 End of Year Certificate. Tax year to 5 April 2025. PAYE reference 120/BR48213"),
            ("scan6.pdf", "P45 Details of employee leaving work"),
            ("scan7.pdf", "SA302 Tax calculation"),
            ("scan8.pdf", "T4 Statement of Remuneration Paid. CPP contributions 3,257.03"),
            ("scan9.pdf", "T4A Statement of Pension, Retirement, Annuity, and Other Income"),
            ("scan10.pdf", "Notice of Assessment 2025"),
            ("scan11.pdf", "PAYG payment summary - individual non-business. Superannuation guarantee"),
        ];
        for (name, text) in cases {
            let hit = classify(name, text);
            assert_eq!(hit.folder, "tax_forms", "{text}");
            assert!(hit.confidence >= 0.9, "{text}");
        }
    }

    #[test]
    fn tax_form_file_names_from_each_country() {
        for name in [
            "W2_2025_Maya_Ortiz.pdf",
            "1099-NEC Brightline Media.pdf",
            "1099-MISC_rent_2025.pdf",
            "form-1040.pdf",
            "P60_2024-25_Eleanor_Hughes.pdf",
            "p45 jan.pdf",
            "T4_2025_Jordan_Reid.pdf",
            "t4a-2025.pdf",
            "PAYG_summary_2024-25.pdf",
        ] {
            assert_eq!(classify(name, "").folder, "tax_forms", "{name}");
        }
        for name in ["IMG_4471.jpg", "Invoice_1044_Harbor_Dental.pdf", "payroll_register_Q4.pdf", "pt45x.pdf", "st4.pdf"] {
            assert_ne!(classify(name, "").folder, "tax_forms", "{name}");
        }
    }

    #[test]
    fn statements_from_each_country() {
        for text in [
            "Business Checking Statement\nStatement period December 1 - December 31, 2025\nBeginning balance $9,880.12",
            "Business Current Account\nSort code 60-14-22\nOpening balance £14,206.55\nHMRC PAYE",
            "Business Chequing Account Statement\nPrairie Credit Union",
            "Business Transaction Account\nBSB 064-218\nClosing balance $21,604.90\nBPAY ATO",
        ] {
            let hit = classify("stmt.pdf", text);
            assert_eq!(hit.folder, "bank_statements", "{text}");
            assert!(hit.doubt.is_none(), "{text}");
        }
    }

    #[test]
    fn each_work_folder_has_a_phrase() {
        let cases = [
            ("a.pdf", "PayNorth\nPayouts summary 2025\nTotal payouts $41,920.00", "income"),
            ("b.pdf", "Payment received\nRetainer deposit", "income"),
            ("c.pdf", "Expense claim for travel", "expenses"),
            ("d.pdf", "Payroll register\nGross pay: $10.00", "payroll"),
            ("e.pdf", "Payroll summary, March 2025\nEmployer NIC £312.40", "payroll"),
            ("f.pdf", "Payslip\nSuperannuation guarantee 11.5%", "payroll"),
            ("g.pdf", "VAT invoice\nAmount due £1,284.60", "invoices"),
            ("h.pdf", "INVOICE\nGST/HST no. 81234 5678 RT0001", "invoices"),
            ("i.pdf", "Tax invoice\nAmount due A$385.00", "invoices"),
            ("j.pdf", "Receipt\nEFTPOS\nTotal A$189.00", "receipts"),
            ("k.pdf", "Thank you for shopping\nTotal C$212.40", "receipts"),
            ("note.txt", "Hi! Here's everything I could find. The coffee one was a client meeting.", "other"),
        ];
        for (name, text, folder) in cases {
            assert_eq!(classify(name, text).folder, folder, "{text}");
        }
    }

    #[test]
    fn an_invoice_marked_paid_is_doubted() {
        let hit = classify("adobe-invoice-nov.pdf", "Adobe\nInvoice\nTotal $59.99\nPAID\nPaid by Visa ending 4242");
        assert_eq!(hit.folder, "invoices");
        assert!(hit.confidence < crate::taxonomy::REVIEW_CONFIDENCE);
        assert!(hit.doubt.unwrap().contains("marked paid"));
        let unpaid = classify("i.pdf", "Invoice 1044\nAmount due $4,800.00\nUnpaid balances accrue no interest.");
        assert!(unpaid.doubt.is_none());
        assert!(unpaid.confidence >= crate::taxonomy::REVIEW_CONFIDENCE);
    }

    #[test]
    fn a_mileage_log_is_an_expense_to_check() {
        let hit = classify("mileage_log_2025.xlsx", "Mileage log 2025\nDate\tFrom\tTo\tPurpose\tMiles");
        assert_eq!(hit.folder, "expenses");
        assert!(hit.confidence < crate::taxonomy::REVIEW_CONFIDENCE);
        assert!(hit.doubt.is_some());
    }

    #[test]
    fn weak_words_ask_to_be_checked_and_match_whole_words() {
        let hit = classify("letter.pdf", "A letter from HMRC about your account");
        assert_eq!(hit.folder, "tax_forms");
        assert!(hit.confidence < crate::taxonomy::REVIEW_CONFIDENCE);
        assert_eq!(classify("menu.txt", "tomato soup and a fresh pastry").folder, "other");
        assert_eq!(classify("menu.txt", "spirsimple").folder, "other");
    }

    #[test]
    fn unknown_scan_filename_is_not_a_tax_form() {
        assert_eq!(classify("IMG_4471.jpg", "").folder, "other");
    }
}
