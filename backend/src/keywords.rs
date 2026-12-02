//! Deterministic folder guess used when no rule matches and Jev is absent
//! or unreachable. Phrases are ordered from most specific to least.

use regex::Regex;
use std::sync::OnceLock;

#[derive(Debug, Clone, PartialEq)]
pub struct KeywordHit {
    pub folder: String,
    pub confidence: f32,
    pub term: Option<String>,
}

pub fn classify(filename: &str, text: &str) -> KeywordHit {
    if filename_tax(filename) {
        return KeywordHit {
            folder: "tax_forms".into(),
            confidence: 0.9,
            term: Some("filename tax form".into()),
        };
    }
    let blob = crate::extract::fold_thai(&format!("{filename}\n{}", crate::extract::arabic_digits(text)).to_lowercase());
    const TABLE: &[(&[&str], &str, f32)] = &[
        (
            &[
                "form w-2",
                "form w2",
                "w-2 wage",
                "1099-nec",
                "1099-misc",
                "form 1040",
                "tax return",
                // The withholding certificate (50 ทวิ) and Thai returns.
                "หนังสือรับรองการหักภาษี",
                "50 ทวิ",
                "50ทวิ",
                "ภ.พ.30",
                "ภ.พ. 30",
                "ภพ.30",
                "ภ.ง.ด.",
                "ภงด.",
                "แบบแสดงรายการภาษี",
            ],
            "tax_forms",
            0.9,
        ),
        // Before payroll: a statement lists salary transfers.
        (
            &[
                "bank statement",
                "account statement",
                "checking account",
                "card statement",
                "transaction listing",
                "รายการเดินบัญชี",
                "รายการเคลื่อนไหวบัญชี",
                "ยอดยกมา",
            ],
            "bank_statements",
            0.88,
        ),
        (
            &[
                "payroll register",
                "pay stub",
                "paystub",
                "wage statement",
                "gross pay",
                "ทะเบียนเงินเดือน",
                "สลิปเงินเดือน",
                "เงินเดือน",
                "สปส. 1-10",
                "สปส.1-10",
                "สปส 1-10",
                "ประกันสังคม",
            ],
            "payroll",
            0.88,
        ),
        // A Thai receipt is often a receipt and tax invoice in one
        // (ใบเสร็จรับเงิน/ใบกำกับภาษี): the receipt wins, so it is checked first.
        (
            &["ใบเสร็จรับเงิน", "ใบเสร็จ", "โอนเงินสำเร็จ", "สลิปโอนเงิน"],
            "receipts",
            0.82,
        ),
        (
            &["invoice", "amount due", "bill to", "ใบแจ้งหนี้", "ใบวางบิล", "ใบกำกับภาษี"],
            "invoices",
            0.84,
        ),
        (
            &["store receipt", "receipt", "card slip"],
            "receipts",
            0.82,
        ),
        (
            &["expense report", "reimbursement", "ใบสำคัญจ่าย", "ใบเบิกเงิน", "เบิกค่าใช้จ่าย"],
            "expenses",
            0.84,
        ),
        (
            &[
                "payment received",
                "retainer received",
                "sales summary",
                "revenue summary",
                "ใบสำคัญรับ",
                "สรุปยอดขาย",
                "รายงานยอดขาย",
            ],
            "income",
            0.86,
        ),
    ];
    for (phrases, folder, confidence) in TABLE {
        for phrase in *phrases {
            if blob.contains(&crate::extract::fold_thai(phrase)) {
                return KeywordHit {
                    folder: (*folder).to_string(),
                    confidence: *confidence,
                    term: Some((*phrase).to_string()),
                };
            }
        }
    }
    KeywordHit {
        folder: "other".into(),
        confidence: 0.35,
        term: None,
    }
}

fn filename_tax(filename: &str) -> bool {
    static RE: OnceLock<Regex> = OnceLock::new();
    let re = RE.get_or_init(|| {
        Regex::new(r"(?i)(^|[^a-z0-9])(w-?2|1099|1040)([^a-z0-9]|$)").unwrap()
    });
    re.is_match(filename)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn staples_receipt_is_a_receipt_without_a_rule() {
        let text = "STAPLES\nStore receipt\nVendor: Staples\nTotal: $86.40\n";
        let hit = classify("staples-store-slip.pdf", text);
        assert_eq!(hit.folder, "receipts");
    }

    #[test]
    fn thai_documents_find_their_folders() {
        let cases = [
            ("r.jpg", "ใบเสร็จรับเงิน/ใบกำกับภาษี\nรวมทั้งสิ้น 1,070.00 บาท", "receipts"),
            ("i.pdf", "ใบแจ้งหนี้\nกรุณาชำระภายใน 30 วัน", "invoices"),
            ("i.pdf", "ใบกำกับภาษี เลขที่ INV-0042", "invoices"),
            ("t.pdf", "หนังสือรับรองการหักภาษี ณ ที่จ่าย ตามมาตรา 50 ทวิ", "tax_forms"),
            ("t.pdf", "แบบ ภ.พ.30 ภาษีมูลค่าเพิ่ม", "tax_forms"),
            ("t.pdf", "แบบ ภ.พ.๓๐", "tax_forms"),
            ("p.pdf", "สลิปเงินเดือน ประจำเดือน ธันวาคม 2568", "payroll"),
            ("p.pdf", "แบบ สปส. 1-10 เงินสมทบประกันสังคม", "payroll"),
            ("b.pdf", "รายการเดินบัญชี ออมทรัพย์\nยอดยกมา 12,000.00", "bank_statements"),
            ("b.pdf", "รายการเดินบัญชี\nโอนออก เงินเดือนพนักงาน 26,600.00", "bank_statements"),
            ("s.jpg", "โอนเงินสำเร็จ\n฿ 450.00", "receipts"),
            ("e.pdf", "ใบสำคัญจ่าย ค่าน้ำมัน", "expenses"),
            ("n.pdf", "สรุปยอดขาย เดือนพฤศจิกายน", "income"),
        ];
        for (name, text, folder) in cases {
            assert_eq!(classify(name, text).folder, folder, "{text}");
        }
    }

    #[test]
    fn each_work_folder_has_a_phrase() {
        let cases = [
            ("pay.pdf", "Payment received\nRetainer received\n", "income"),
            ("exp.pdf", "Expense report for travel", "expenses"),
            ("pay.pdf", "Payroll register\nGross pay: $10.00", "payroll"),
            ("stmt.pdf", "First National\nBank statement\n", "bank_statements"),
            ("form-w2-2025.pdf", "wages", "tax_forms"),
            ("inv.pdf", "INVOICE\nAmount due: $10.00\n", "invoices"),
            ("slip.pdf", "Store receipt\nTotal: $4.00", "receipts"),
            ("note.txt", "Please call the landlord about the leak.", "other"),
        ];
        for (name, text, folder) in cases {
            assert_eq!(classify(name, text).folder, folder, "{name}");
        }
    }

    #[test]
    fn unknown_scan_filename_is_not_a_tax_form() {
        assert_eq!(classify("scan-photo-12.png", "").folder, "other");
    }
}
