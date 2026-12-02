//! Local field finding. Regex proposes candidate spans; code parses the span
//! it keeps. Jev may later pick which span is the total, the vendor, or the
//! document date, but it never invents a string that was not already here.

use chrono::NaiveDate;
use regex::Regex;
use std::sync::OnceLock;

#[derive(Debug, Clone, PartialEq)]
pub struct Fields {
    pub vendor: Option<String>,
    pub amount_cents: Option<i64>,
    pub doc_date: Option<NaiveDate>,
    pub vendor_candidates: Vec<String>,
    pub amount_candidates: Vec<String>,
    pub date_candidates: Vec<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct DocText {
    pub filename: String,
    pub text: String,
    pub fields: Fields,
}

/// Thai with its tone marks dropped and ำ whole, for matching words only.
/// PDF readers often lose a tone mark (ใบแจ้งหนี้ comes out ใบแจงหนี้) or split
/// ำ into ํ and า, so labels and keywords are compared in this form.
pub fn fold_thai(text: &str) -> String {
    let bare: String = text
        .chars()
        .filter(|c| !matches!(c, '\u{0E47}'..='\u{0E4C}'))
        .collect();
    bare.replace("\u{0E4D}\u{0E32}", "\u{0E33}")
}

/// Thai digits (๐–๙) as Arabic ones, so "๑,๐๗๐.๐๐ บาท" reads like "1,070.00 บาท".
pub fn arabic_digits(text: &str) -> std::borrow::Cow<'_, str> {
    if !text.chars().any(|c| ('๐'..='๙').contains(&c)) {
        return std::borrow::Cow::Borrowed(text);
    }
    text.chars()
        .map(|c| match c {
            '๐'..='๙' => char::from(b'0' + (c as u32 - '๐' as u32) as u8),
            _ => c,
        })
        .collect::<String>()
        .into()
}

pub fn analyze(filename: &str, text: &str) -> DocText {
    let original = text;
    let text = &*arabic_digits(text);
    let vendor_candidates = vendor_candidates(text);
    let amount_candidates = amount_candidates(text);
    let date_candidates = date_candidates(text);
    let vendor = vendor_candidates.first().cloned();
    let amount_cents = pick_amount(text, &amount_candidates);
    let doc_date = pick_date(text, &date_candidates);
    DocText {
        filename: filename.to_string(),
        text: original.to_string(),
        fields: Fields {
            vendor,
            amount_cents,
            doc_date,
            vendor_candidates,
            amount_candidates,
            date_candidates,
        },
    }
}

/// Rebuild a document from what we stored, so a later rule can see a vendor
/// Jev picked off an image even when the file had no text layer.
pub fn from_stored(filename: &str, text: &str, vendor: Option<&str>) -> DocText {
    let mut doc = analyze(filename, text);
    if doc.fields.vendor.is_none() {
        if let Some(vendor) = vendor.map(str::trim).filter(|s| !s.is_empty()) {
            doc.fields.vendor = Some(vendor.to_string());
            if !doc
                .fields
                .vendor_candidates
                .iter()
                .any(|c| c.eq_ignore_ascii_case(vendor))
            {
                doc.fields.vendor_candidates.insert(0, vendor.to_string());
            }
        }
    }
    doc
}

pub fn parse_known_date(raw: &str) -> Option<NaiveDate> {
    let raw = raw.trim();
    if let Ok(date) = NaiveDate::parse_from_str(raw, "%Y-%m-%d") {
        return Some(date);
    }
    if let Ok(date) = NaiveDate::parse_from_str(raw, "%m/%d/%Y") {
        return Some(date);
    }
    let re = Regex::new(
        r"(?i)^(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),\s+(\d{4})$",
    )
    .unwrap();
    let cap = re.captures(raw)?;
    let month = month_number(&cap[1])?;
    let day: u32 = cap[2].parse().ok()?;
    let year: i32 = cap[3].parse().ok()?;
    NaiveDate::from_ymd_opt(year, month, day)
}

pub fn parse_money(raw: &str) -> Option<i64> {
    let cleaned: String = raw
        .chars()
        .filter(|c| c.is_ascii_digit() || *c == '.')
        .collect();
    if cleaned.is_empty() {
        return None;
    }
    let (whole, frac) = match cleaned.split_once('.') {
        Some((w, f)) => (w, f),
        None => (cleaned.as_str(), "00"),
    };
    if whole.is_empty() || !whole.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    let w: i64 = whole.parse().ok()?;
    let mut frac_digits: String = frac.chars().filter(|c| c.is_ascii_digit()).collect();
    while frac_digits.len() < 2 {
        frac_digits.push('0');
    }
    let cents: i64 = frac_digits[..2].parse().ok()?;
    Some(w.saturating_mul(100) + cents)
}

fn vendor_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"(?im)^(?:vendor|merchant|payee|supplier|billed by|paid to|ผู้?ขาย|ชื่อร้?าน|ร้?านค้?า|ผู้?ให้?บริการ|ชื่อผู้?ขาย)\s*[:\-]\s*(.+?)\s*$")
            .unwrap()
    })
}

fn money_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    // Dollars as before; baht as ฿1,234.00, 1,234.00 บาท or 1,234 THB.
    RE.get_or_init(|| {
        Regex::new(concat!(
            r"\$\s?\d{1,3}(?:,\d{3})*\.\d{2}",
            r"|฿\s?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{2})?",
            r"|(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{2})?\s?(?:บาท|THB)",
        ))
        .unwrap()
    })
}

/// A figure with no currency mark, trusted only on a line labelled as a
/// Thai total ("รวมเงิน 1,070.00"), which is how most Thai receipts print it.
fn plain_money_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2}").unwrap())
}

fn thai_total_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    // Written as fold_thai leaves them: no tone marks.
    RE.get_or_init(|| Regex::new(r"รวมทังสิน|ยอดรวม|รวมเงิน|ยอดชำระ|ยอดสุทธิ|จำนวนเงิน|เงินได").unwrap())
}

/// "THB" when the text prices things in baht, or is in Thai with no dollar
/// sign; else "USD" (the English sample files).
pub fn currency_of(text: &str) -> &'static str {
    let baht = text.contains('฿') || text.contains("บาท") || text.contains("THB");
    let thai = text.chars().any(|c| ('\u{0E01}'..='\u{0E5B}').contains(&c));
    if baht || (thai && !text.contains('$')) {
        "THB"
    } else {
        "USD"
    }
}

/// Thai months, full and short ("ธันวาคม", "ธ.ค."), with a day and a year,
/// the year usually Buddhist-era ("18 ธันวาคม 2568").
fn thai_month_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"(\d{1,2})\s*(มกราคม|กุมภาพันธ์?|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม|ม\.ค\.|ก\.พ\.|มี\.ค\.|เม\.ย\.|พ\.ค\.|มิ\.ย\.|ก\.ค\.|ส\.ค\.|ก\.ย\.|ต\.ค\.|พ\.ย\.|ธ\.ค\.)\s*(\d{4})").unwrap()
    })
}

fn thai_month_number(name: &str) -> Option<u32> {
    const MONTHS: [(&str, &str); 12] = [
        ("มกราคม", "ม.ค."),
        ("กุมภาพันธ์", "ก.พ."),
        ("มีนาคม", "มี.ค."),
        ("เมษายน", "เม.ย."),
        ("พฤษภาคม", "พ.ค."),
        ("มิถุนายน", "มิ.ย."),
        ("กรกฎาคม", "ก.ค."),
        ("สิงหาคม", "ส.ค."),
        ("กันยายน", "ก.ย."),
        ("ตุลาคม", "ต.ค."),
        ("พฤศจิกายน", "พ.ย."),
        ("ธันวาคม", "ธ.ค."),
    ];
    MONTHS
        .iter()
        .position(|(full, short)| fold_thai(name) == fold_thai(full) || name == *short)
        .map(|i| i as u32 + 1)
}

/// A Buddhist-era year (2568) is the Gregorian year plus 543.
fn gregorian(year: i32) -> i32 {
    if year > 2400 { year - 543 } else { year }
}

fn iso_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"\b(\d{4})-(\d{2})-(\d{2})\b").unwrap())
}

fn slash_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"\b(\d{1,2})/(\d{1,2})/(\d{4})\b").unwrap())
}

fn month_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"(?i)\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),\s+(\d{4})\b")
            .unwrap()
    })
}

fn vendor_candidates(text: &str) -> Vec<String> {
    let mut out = Vec::new();
    for cap in vendor_re().captures_iter(text) {
        let name = cap.get(1).map(|m| m.as_str().trim()).unwrap_or("");
        if name.is_empty() || name.len() > 120 {
            continue;
        }
        if out.iter().any(|e: &String| e.eq_ignore_ascii_case(name)) {
            continue;
        }
        out.push(name.to_string());
        if out.len() == 8 {
            break;
        }
    }
    out
}

fn amount_candidates(text: &str) -> Vec<String> {
    let mut out = Vec::new();
    for m in money_re().find_iter(text) {
        let raw = m.as_str().trim().to_string();
        if out.contains(&raw) {
            continue;
        }
        out.push(raw);
        if out.len() == 8 {
            break;
        }
    }
    out
}

#[derive(Clone)]
struct FoundDate {
    raw: String,
    date: NaiveDate,
}

fn date_candidates(text: &str) -> Vec<String> {
    found_dates(text).into_iter().map(|d| d.raw).collect()
}

fn found_dates(text: &str) -> Vec<FoundDate> {
    let mut out = Vec::new();
    let mut push = |raw: String, date: NaiveDate| {
        if out.iter().any(|d: &FoundDate| d.raw == raw) {
            return;
        }
        if out.len() == 8 {
            return;
        }
        out.push(FoundDate { raw, date });
    };
    for cap in iso_re().captures_iter(text) {
        let raw = cap.get(0).unwrap().as_str().to_string();
        if let Some(date) = ymd(
            cap[1].parse().ok(),
            cap[2].parse().ok(),
            cap[3].parse().ok(),
        ) {
            push(raw, date);
        }
    }
    for cap in month_re().captures_iter(text) {
        let raw = cap.get(0).unwrap().as_str().to_string();
        let month = month_number(&cap[1]);
        let day: Option<u32> = cap[2].parse().ok();
        let year: Option<i32> = cap[3].parse().ok();
        if let Some(date) = ymd(year, month, day) {
            push(raw, date);
        }
    }
    for cap in thai_month_re().captures_iter(text) {
        let raw = cap.get(0).unwrap().as_str().to_string();
        let day: Option<u32> = cap[1].parse().ok();
        let month = thai_month_number(&cap[2]);
        let year: Option<i32> = cap[3].parse().ok().map(gregorian);
        if let Some(date) = ymd(year, month, day) {
            push(raw, date);
        }
    }
    for cap in slash_re().captures_iter(text) {
        let raw = cap.get(0).unwrap().as_str().to_string();
        let first: Option<u32> = cap[1].parse().ok();
        let second: Option<u32> = cap[2].parse().ok();
        let year: i32 = match cap[3].parse() {
            Ok(year) => year,
            Err(_) => continue,
        };
        // A Buddhist-era year means a Thai date: day first (18/12/2568).
        let (month, day, year) = if year > 2400 { (second, first, gregorian(year)) } else { (first, second, year) };
        if let Some(date) = ymd(Some(year), month, day) {
            push(raw, date);
        }
    }
    out
}

fn ymd(year: Option<i32>, month: Option<u32>, day: Option<u32>) -> Option<NaiveDate> {
    NaiveDate::from_ymd_opt(year?, month?, day?)
}

fn month_number(name: &str) -> Option<u32> {
    Some(match name.to_ascii_lowercase().as_str() {
        "january" => 1,
        "february" => 2,
        "march" => 3,
        "april" => 4,
        "may" => 5,
        "june" => 6,
        "july" => 7,
        "august" => 8,
        "september" => 9,
        "october" => 10,
        "november" => 11,
        "december" => 12,
        _ => return None,
    })
}

fn pick_amount(text: &str, candidates: &[String]) -> Option<i64> {
    let labeled = Regex::new(r"(?i)\b(total due|amount due|grand total|total|gross pay|wages)\b").unwrap();
    for line in text.lines().rev() {
        let folded = fold_thai(line);
        if Regex::new(r"(?i)subtotal|กอนภาษี").unwrap().is_match(&folded) {
            continue;
        }
        let thai = thai_total_re().is_match(&folded);
        if labeled.is_match(line) || thai {
            if let Some(raw) = money_re().find(line) {
                if let Some(cents) = parse_money(raw.as_str()) {
                    return Some(cents);
                }
            }
            if thai {
                if let Some(cents) = plain_money_re().find(line).and_then(|raw| parse_money(raw.as_str())) {
                    return Some(cents);
                }
            }
        }
    }
    parse_money(candidates.last()?)
}

fn pick_date(text: &str, _candidates: &[String]) -> Option<NaiveDate> {
    let found = found_dates(text);
    if found.is_empty() {
        return None;
    }
    let date_word = Regex::new(r"(?i)\bdate\b|วันที").unwrap();
    for line in text.lines() {
        if !date_word.is_match(line) {
            continue;
        }
        if let Some(hit) = found.iter().find(|d| line.contains(d.raw.as_str())) {
            return Some(hit.date);
        }
    }
    Some(found[0].date)
}

#[cfg(test)]
mod tests {
    use super::*;

    const STAPLES: &str = "\
STAPLES
Store receipt
Vendor: Staples
Copy paper and toner
Subtotal: $80.00
Tax: $6.40
Total: $86.40
Date: November 2, 2025
Paid by Visa ending 4242
";

    #[test]
    fn parses_money_with_commas() {
        assert_eq!(parse_money("$2,400.00"), Some(240_000));
        assert_eq!(parse_money("$86.40"), Some(8_640));
        assert_eq!(parse_money("nope"), None);
    }

    #[test]
    fn staples_fields_prefer_total_and_labeled_vendor() {
        let doc = analyze("staples-store-slip.pdf", STAPLES);
        assert_eq!(doc.fields.vendor.as_deref(), Some("Staples"));
        assert_eq!(doc.fields.amount_cents, Some(8_640));
        assert_eq!(
            doc.fields.doc_date,
            Some(NaiveDate::from_ymd_opt(2025, 11, 2).unwrap())
        );
        assert!(doc.fields.amount_candidates.iter().any(|a| a.contains("80.00")));
        assert!(doc.fields.amount_candidates.iter().any(|a| a.contains("86.40")));
    }

    #[test]
    fn iso_date_on_a_date_line_wins() {
        let text = "Invoice 1044\nAmount due: $1,800.00\nIssued 2025-01-02\nDate: 2025-10-14\n";
        let doc = analyze("issued-invoice-1044.pdf", text);
        assert_eq!(doc.fields.amount_cents, Some(180_000));
        let w2 = analyze(
            "form-w2-2025.pdf",
            "Wages: $57,600.00\nFederal income tax withheld: $6,200.00\n",
        );
        assert_eq!(w2.fields.amount_cents, Some(5_760_000));
        assert_eq!(
            doc.fields.doc_date,
            Some(NaiveDate::from_ymd_opt(2025, 10, 14).unwrap())
        );
    }

    const THAI_RECEIPT: &str = "\
ร้านกาแฟบ้านสวน
ใบเสร็จรับเงิน/ใบกำกับภาษีอย่างย่อ
ผู้ขาย: ร้านกาแฟบ้านสวน
วันที่ 18 ธันวาคม 2568
ลาเต้เย็น 2 แก้ว
รวมเงิน 1,000.00
ภาษีมูลค่าเพิ่ม 7% 70.00
รวมทั้งสิ้น 1,070.00 บาท
";

    #[test]
    fn thai_receipt_reads_vendor_baht_total_and_buddhist_year() {
        let doc = analyze("slip.jpg", THAI_RECEIPT);
        assert_eq!(doc.fields.vendor.as_deref(), Some("ร้านกาแฟบ้านสวน"));
        assert_eq!(doc.fields.amount_cents, Some(107_000));
        assert_eq!(
            doc.fields.doc_date,
            Some(NaiveDate::from_ymd_opt(2025, 12, 18).unwrap())
        );
        assert_eq!(currency_of(THAI_RECEIPT), "THB");
        assert_eq!(currency_of(STAPLES), "USD");
    }

    #[test]
    fn baht_written_every_common_way() {
        for (text, cents) in [
            ("ยอดชำระ ฿2,500", 250_000),
            ("รวม 12,345.50 บาท", 1_234_550),
            ("Total 980 THB", 98_000),
            ("รวมทั้งสิ้น ๑,๐๗๐.๐๐ บาท", 107_000),
            ("ยอดสุทธิ 4,280.00", 428_000),
        ] {
            assert_eq!(analyze("x.pdf", text).fields.amount_cents, Some(cents), "{text}");
        }
        // A bare figure is not money unless a Thai total labels it.
        assert_eq!(analyze("x.pdf", "เลขที่ 1044.00").fields.amount_cents, None);
    }

    #[test]
    fn thai_dates_short_months_and_slashes() {
        for (text, ymd) in [
            ("วันที่ 5 ม.ค. 2569", (2026, 1, 5)),
            ("วันที่: 18/12/2568", (2025, 12, 18)),
            ("Date: 12/18/2025", (2025, 12, 18)),
            ("วันที่ 30 กันยายน 2025", (2025, 9, 30)),
        ] {
            let (y, m, d) = ymd;
            assert_eq!(
                analyze("x.pdf", text).fields.doc_date,
                Some(NaiveDate::from_ymd_opt(y, m, d).unwrap()),
                "{text}"
            );
        }
    }

    #[test]
    fn stored_vendor_fills_a_gap_left_by_the_text() {
        let doc = from_stored("scan-photo-12.png", "", Some("Bluebottle Coffee"));
        assert_eq!(doc.fields.vendor.as_deref(), Some("Bluebottle Coffee"));
    }
}
