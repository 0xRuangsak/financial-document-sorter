//! Local field finding. Regex proposes candidate spans; code parses the span
//! it keeps. Jev may later pick which span is the total, the vendor, or the
//! document date, but it never invents a string that was not already here.
//!
//! Documents come from the US, the UK, Canada and Australia, so money may be
//! written $, US$, C$, A$, £ or with a currency code, and a slashed date may be
//! month first (US) or day first (UK, AU).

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
    /// Whether slashed dates in this document read day first (31/03/2025).
    pub day_first: bool,
}

/// Read a document with no client country known. Slashed dates are month
/// first unless the text itself says otherwise (see [`analyze_in`]).
pub fn analyze(filename: &str, text: &str) -> DocText {
    analyze_in(filename, text, None)
}

/// Read a document for a client in `country` ("US", "UK", "CA" or "AU").
/// "UK" and "AU" read slashed dates day first. "US", "CA" and None read them
/// month first, unless a date only makes sense day first (31/03/2025) or the
/// text carries a UK or Australian mark (£, GBP, A$, AUD, HMRC, ATO, ABN,
/// BSB, sort code, VAT).
pub fn analyze_in(filename: &str, text: &str, country: Option<&str>) -> DocText {
    let day_first = day_first_for(text, country);
    let vendor_candidates = vendor_candidates(text);
    let amount_candidates = amount_candidates(text);
    let found = found_dates(text, day_first);
    let vendor = vendor_candidates.first().cloned();
    let amount_cents = pick_amount(text, &amount_candidates);
    let doc_date = pick_date(text, &found);
    DocText {
        filename: filename.to_string(),
        text: text.to_string(),
        fields: Fields {
            vendor,
            amount_cents,
            doc_date,
            vendor_candidates,
            amount_candidates,
            date_candidates: unique(found.into_iter().map(|d| d.raw)),
        },
        day_first,
    }
}

/// Rebuild a document from what we stored, so a later rule can see a vendor
/// Jev picked off an image even when the file had no text layer.
pub fn from_stored(filename: &str, text: &str, vendor: Option<&str>) -> DocText {
    from_stored_in(filename, text, vendor, None)
}

/// [`from_stored`] for a client in a known country (see [`analyze_in`]).
pub fn from_stored_in(filename: &str, text: &str, vendor: Option<&str>, country: Option<&str>) -> DocText {
    let mut doc = analyze_in(filename, text, country);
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

/// The currency a document names outright: "GBP" for £ or GBP, "AUD" for A$,
/// AU$ or AUD, "CAD" for C$, CA$ or CAD, "USD" for US$ or USD. A bare "$" is
/// any of three currencies, so it gives None and the caller uses the
/// client's own currency (see [`currency_for_country`]).
pub fn currency_of(text: &str) -> Option<&'static str> {
    static RE: OnceLock<Regex> = OnceLock::new();
    let re = RE.get_or_init(|| {
        Regex::new(r"£|\bGBP\b|\bAUD\b|\bAU\$|\bA\$|\bCAD\b|\bCA\$|\bC\$|\bUSD\b|\bUS\$").unwrap()
    });
    let mut counts = [0usize; 4];
    for m in re.find_iter(text) {
        let i = match m.as_str() {
            "£" | "GBP" => 0,
            "AUD" | "AU$" | "A$" => 1,
            "CAD" | "CA$" | "C$" => 2,
            _ => 3,
        };
        counts[i] += 1;
    }
    let best = (0..4).filter(|&i| counts[i] > 0).max_by_key(|&i| (counts[i], 3 - i))?;
    Some(["GBP", "AUD", "CAD", "USD"][best])
}

/// The currency a client in `country` keeps its books in.
pub fn currency_for_country(country: &str) -> Option<&'static str> {
    Some(match country.trim().to_ascii_uppercase().as_str() {
        "US" | "USA" => "USD",
        "UK" | "GB" => "GBP",
        "CA" => "CAD",
        "AU" => "AUD",
        _ => return None,
    })
}

/// Whether a document's slashed dates read day first. See [`analyze_in`].
pub fn day_first_for(text: &str, country: Option<&str>) -> bool {
    let country = country.map(|c| c.trim().to_ascii_uppercase());
    if matches!(country.as_deref(), Some("UK" | "GB" | "AU")) {
        return true;
    }
    if slash_re()
        .captures_iter(text)
        .any(|cap| cap[1].parse::<u32>().is_ok_and(|n| n > 12) && cap[2].parse::<u32>().is_ok_and(|n| n <= 12))
    {
        return true;
    }
    day_first_marks().is_match(text)
}

fn day_first_marks() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"£|\bGBP\b|\bA\$|\bAU\$|\bAUD\b|\bHMRC\b|\bATO\b|\bABN\b|\bBSB\b|(?i:\bsort code\b)|\bVAT\b").unwrap()
    })
}

/// Parse one date span on its own. A slashed date reads month first unless
/// it only makes sense day first, or the span carries a UK or AU mark.
pub fn parse_known_date(raw: &str) -> Option<NaiveDate> {
    parse_date_in(raw, day_first_marks().is_match(raw))
}

/// Parse one date span, reading a slashed date day first when `day_first`.
pub fn parse_date_in(raw: &str, day_first: bool) -> Option<NaiveDate> {
    found_dates(raw.trim(), day_first).into_iter().next().map(|d| d.date)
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

/// "Vendor: Staples", "From: Mill Lane Flour Co.", "Store: Staples #0417".
fn vendor_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"(?im)^[ \t]*(?:vendor|merchant|payee|supplier|seller|billed by|paid to|from|issued by|employer|payer|bank|store)[ \t]*[:\-][ \t]*(.+?)[ \t]*$")
            .unwrap()
    })
}

/// A form box label whose value sits on the line below it, as on a W-2
/// ("c Employer's name, address, and ZIP code"), a 1099 ("PAYER'S name, ..."),
/// a P60, a T4 or a PAYG payment summary.
fn vendor_box_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"(?i)^[ \t]*(?:[a-z][ \t]+)?(?:employer|payer)(?:['’]s)?[ \t]+name\b").unwrap()
    })
}

/// Words that belong to a form label, not to a name written in the box.
fn label_words() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"(?i)\b(address|zip|postal code|telephone|city or town)\b").unwrap())
}

fn money_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        let num = r"(?:\d{1,3}(?:,\d{3})+|\d+)";
        Regex::new(&format!(
            r"(?:\b(?:US|CA|AU|C|A))?\$[ \t]?{num}(?:\.\d{{2}})?|£[ \t]?{num}(?:\.\d{{2}})?|\b(?:USD|CAD|AUD|GBP)[ \t]?{num}\.\d{{2}}\b|\b{num}\.\d{{2}}[ \t]?(?:USD|CAD|AUD|GBP)\b"
        ))
        .unwrap()
    })
}

const MONTHS: &str = r"(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)";

fn iso_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"\b(\d{4})-(\d{2})-(\d{2})\b").unwrap())
}

fn slash_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"\b(\d{1,2})/(\d{1,2})/(\d{4})\b").unwrap())
}

/// "November 2, 2025", "Nov 2, 2025", "Nov. 2 2025".
fn month_day_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(&format!(r"(?i)\b{MONTHS}\.?[ \t]+(\d{{1,2}})(?:st|nd|rd|th)?,?[ \t]+(\d{{4}})\b")).unwrap()
    })
}

/// "2 November 2025", "02 Nov 2025", "5th April 2025".
fn day_month_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(&format!(r"(?i)\b(\d{{1,2}})(?:st|nd|rd|th)?[ \t]+{MONTHS}\.?,?[ \t]+(\d{{4}})\b")).unwrap()
    })
}

/// Drop a store number or trailing punctuation: "Staples #0417" is Staples.
fn clean_vendor(raw: &str) -> Option<String> {
    static RE: OnceLock<Regex> = OnceLock::new();
    let re = RE.get_or_init(|| Regex::new(r"(?i)[ \t]+(?:#|no\.?[ \t]*|store[ \t]+)\d[\w-]*$").unwrap());
    let name = re.replace(raw.trim(), "");
    let name = name.trim().trim_end_matches([',', ';', '.']).trim();
    let first = name.chars().next()?;
    if !first.is_alphabetic() || name.len() > 120 || name.contains(':') {
        return None;
    }
    Some(name.to_string())
}

fn vendor_candidates(text: &str) -> Vec<String> {
    let mut found: Vec<(usize, String)> = Vec::new();
    for cap in vendor_re().captures_iter(text) {
        let m = cap.get(1).unwrap();
        if let Some(name) = clean_vendor(m.as_str()) {
            found.push((m.start(), name));
        }
    }
    let mut offset = 0;
    let mut lines = text.split_inclusive('\n').peekable();
    while let Some(line) = lines.next() {
        let start = offset;
        offset += line.len();
        if !vendor_box_re().is_match(line) || line.contains(':') {
            continue;
        }
        // A long label can wrap ("…, country,\nZIP or foreign postal code").
        let next = lines.clone().take(3).find(|l| !l.trim().is_empty() && !label_words().is_match(l));
        if let Some(next) = next {
            if let Some(name) = clean_vendor(next) {
                if name.chars().any(|c| c.is_alphabetic()) {
                    found.push((start, name));
                }
            }
        }
    }
    found.sort_by_key(|(at, _)| *at);
    let mut out: Vec<String> = Vec::new();
    for (_, name) in found {
        if out.iter().any(|e| e.eq_ignore_ascii_case(&name)) {
            continue;
        }
        out.push(name);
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
    at: usize,
    raw: String,
    date: NaiveDate,
}

fn found_dates(text: &str, day_first: bool) -> Vec<FoundDate> {
    let mut all: Vec<FoundDate> = Vec::new();
    let mut push = |at: usize, raw: &str, date: Option<NaiveDate>| {
        if let Some(date) = date {
            all.push(FoundDate { at, raw: raw.to_string(), date });
        }
    };
    for cap in iso_re().captures_iter(text) {
        let m = cap.get(0).unwrap();
        push(m.start(), m.as_str(), ymd(cap[1].parse().ok(), cap[2].parse().ok(), cap[3].parse().ok()));
    }
    for cap in month_day_re().captures_iter(text) {
        let m = cap.get(0).unwrap();
        push(m.start(), m.as_str(), ymd(cap[3].parse().ok(), month_number(&cap[1]), cap[2].parse().ok()));
    }
    for cap in day_month_re().captures_iter(text) {
        let m = cap.get(0).unwrap();
        push(m.start(), m.as_str(), ymd(cap[3].parse().ok(), month_number(&cap[2]), cap[1].parse().ok()));
    }
    for cap in slash_re().captures_iter(text) {
        let m = cap.get(0).unwrap();
        let first: Option<u32> = cap[1].parse().ok();
        let second: Option<u32> = cap[2].parse().ok();
        let year: Option<i32> = cap[3].parse().ok();
        // Read the document's way first; fall back to the only reading that
        // makes a date (13/02/2025 can only be day first).
        let (month, day) = if day_first { (second, first) } else { (first, second) };
        let date = ymd(year, month, day).or_else(|| ymd(year, day, month));
        push(m.start(), m.as_str(), date);
    }
    all.sort_by_key(|d| d.at);
    let mut out: Vec<FoundDate> = Vec::new();
    for d in all {
        // Two patterns can find overlapping spans; keep the first. The same
        // date written twice stays twice, so each line keeps its own date.
        if out.iter().any(|e| d.at >= e.at && d.at < e.at + e.raw.len()) {
            continue;
        }
        out.push(d);
    }
    out
}

/// The first eight distinct spans, in order.
fn unique(spans: impl Iterator<Item = String>) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for span in spans {
        if !out.contains(&span) {
            out.push(span);
        }
        if out.len() == 8 {
            break;
        }
    }
    out
}

fn ymd(year: Option<i32>, month: Option<u32>, day: Option<u32>) -> Option<NaiveDate> {
    NaiveDate::from_ymd_opt(year?, month?, day?)
}

fn month_number(name: &str) -> Option<u32> {
    let lower = name.to_ascii_lowercase();
    let key = lower.get(..3)?;
    Some(match key {
        "jan" => 1,
        "feb" => 2,
        "mar" => 3,
        "apr" => 4,
        "may" => 5,
        "jun" => 6,
        "jul" => 7,
        "aug" => 8,
        "sep" => 9,
        "oct" => 10,
        "nov" => 11,
        "dec" => 12,
        _ => return None,
    })
}

/// Labels for the figure a document is about, strongest first. Within a
/// tier the last labelled line wins, as a total sits below its lines.
fn amount_labels() -> &'static [Regex] {
    static RES: OnceLock<Vec<Regex>> = OnceLock::new();
    RES.get_or_init(|| {
        [
            r"(?i)\b(total due|amount due|balance due|grand total|amount payable|total payable|ending balance|closing balance|new balance|total payouts|net payouts)\b",
            r"(?i)\btotals?\b",
            r"(?i)\b(wages|gross pay|gross payments|nonemployee compensation|rents|employment income|pay in this employment|amount received|amount paid|deposit amount)\b",
            r"(?i)\bamount\b",
        ]
        .iter()
        .map(|re| Regex::new(re).unwrap())
        .collect()
    })
}

fn pick_amount(text: &str, candidates: &[String]) -> Option<i64> {
    static SKIP: OnceLock<Regex> = OnceLock::new();
    let skip = SKIP.get_or_init(|| Regex::new(r"(?i)sub-?total|total tax|tax total|before tax").unwrap());
    let lines: Vec<&str> = text.lines().collect();
    for label in amount_labels() {
        for (i, line) in lines.iter().enumerate().rev() {
            if skip.is_match(line) {
                continue;
            }
            let Some(hit) = label.find(line) else { continue };
            // The figure after the label on the same line…
            if let Some(cents) = money_re().find(&line[hit.end()..]).and_then(|m| parse_money(m.as_str())) {
                return Some(cents);
            }
            // …or, on a form, alone on the line below the box label.
            if let Some(next) = lines[i + 1..].iter().find(|l| !l.trim().is_empty()) {
                let trimmed = next.trim_start();
                if let Some(m) = money_re().find(trimmed) {
                    if m.start() == 0 {
                        if let Some(cents) = parse_money(m.as_str()) {
                            return Some(cents);
                        }
                    }
                }
            }
        }
    }
    parse_money(candidates.last()?)
}

fn pick_date(text: &str, found: &[FoundDate]) -> Option<NaiveDate> {
    static DATE_WORD: OnceLock<Regex> = OnceLock::new();
    static NOT_DOC_DATE: OnceLock<Regex> = OnceLock::new();
    let date_word = DATE_WORD.get_or_init(|| Regex::new(r"(?i)\b(date|dated)\b").unwrap());
    let not_doc_date = NOT_DOC_DATE.get_or_init(|| Regex::new(r"(?i)\b(due|birth)\b").unwrap());
    if found.is_empty() {
        return None;
    }
    let lines: Vec<(usize, &str)> = text
        .split_inclusive('\n')
        .scan(0, |offset, line| {
            let start = *offset;
            *offset += line.len();
            Some((start, line))
        })
        .collect();
    let in_line = |start: usize, line: &str| found.iter().find(|d| d.at >= start && d.at < start + line.len());
    for (i, &(start, line)) in lines.iter().enumerate() {
        if !date_word.is_match(line) || not_doc_date.is_match(line) {
            continue;
        }
        if let Some(hit) = in_line(start, line) {
            return Some(hit.date);
        }
        // On a form the date sits alone in the box under its label.
        if let Some(&(next_start, next)) = lines[i + 1..].iter().find(|(_, l)| !l.trim().is_empty()) {
            let lead = next.len() - next.trim_start().len();
            if let Some(hit) = in_line(next_start, next).filter(|d| d.at == next_start + lead) {
                return Some(hit.date);
            }
        }
    }
    Some(found[0].date)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn d(y: i32, m: u32, day: u32) -> Option<NaiveDate> {
        NaiveDate::from_ymd_opt(y, m, day)
    }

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
    fn money_in_every_currency_we_serve() {
        for (text, cents) in [
            ("Total: $86.40", 8_640),
            ("Total US$1,200.00", 120_000),
            ("Total C$212.40", 21_240),
            ("Amount due CA$3,412.50", 341_250),
            ("Total A$189.00", 18_900),
            ("Total AU$ 45.00", 4_500),
            ("Amount due £1,284.60", 128_460),
            ("Amount due 1,284.60 GBP", 128_460),
            ("Amount due GBP 1,284.60", 128_460),
            ("Total 980.00 CAD", 98_000),
            ("Total AUD 72.10", 7_210),
            ("Total USD 59.99", 5_999),
        ] {
            assert_eq!(analyze("x.pdf", text).fields.amount_cents, Some(cents), "{text}");
        }
        // A bare figure with no currency is not money.
        assert_eq!(analyze("x.pdf", "Invoice 1044.00").fields.amount_cents, None);
        assert_eq!(analyze("x.pdf", "Tax year 2025").fields.amount_cents, None);
    }

    #[test]
    fn currency_is_named_only_by_an_explicit_mark() {
        assert_eq!(currency_of("Total £46.80"), Some("GBP"));
        assert_eq!(currency_of("Amount due 1,284.60 GBP"), Some("GBP"));
        assert_eq!(currency_of("Total A$189.00"), Some("AUD"));
        assert_eq!(currency_of("All amounts in AUD"), Some("AUD"));
        assert_eq!(currency_of("Total C$212.40"), Some("CAD"));
        assert_eq!(currency_of("Amount due CA$3,412.50"), Some("CAD"));
        assert_eq!(currency_of("Total US$59.99"), Some("USD"));
        assert_eq!(currency_of("Total 59.99 USD"), Some("USD"));
        assert_eq!(currency_of(STAPLES), None, "a bare $ is ambiguous");
        assert_eq!(currency_of("no money here"), None);
        assert_eq!(currency_for_country("UK"), Some("GBP"));
        assert_eq!(currency_for_country("ca"), Some("CAD"));
        assert_eq!(currency_for_country("AU"), Some("AUD"));
        assert_eq!(currency_for_country("US"), Some("USD"));
    }

    #[test]
    fn staples_fields_prefer_total_and_labeled_vendor() {
        let doc = analyze("staples-store-slip.pdf", STAPLES);
        assert_eq!(doc.fields.vendor.as_deref(), Some("Staples"));
        assert_eq!(doc.fields.amount_cents, Some(8_640));
        assert_eq!(doc.fields.doc_date, d(2025, 11, 2));
        assert!(doc.fields.amount_candidates.iter().any(|a| a.contains("80.00")));
        assert!(doc.fields.amount_candidates.iter().any(|a| a.contains("86.40")));
    }

    #[test]
    fn iso_date_on_a_date_line_wins() {
        let text = "Invoice 1044\nAmount due: $1,800.00\nIssued 2025-01-02\nDate: 2025-10-14\n";
        let doc = analyze("issued-invoice-1044.pdf", text);
        assert_eq!(doc.fields.amount_cents, Some(180_000));
        assert_eq!(doc.fields.doc_date, d(2025, 10, 14));
        let w2 = analyze("form-w2-2025.pdf", "Wages: $57,600.00\nFederal income tax withheld: $6,200.00\n");
        assert_eq!(w2.fields.amount_cents, Some(5_760_000));
    }

    #[test]
    fn us_dates_in_every_common_spelling() {
        for (text, want) in [
            ("Date: November 2, 2025", d(2025, 11, 2)),
            ("Date: Nov 2, 2025", d(2025, 11, 2)),
            ("Date: Nov. 2 2025", d(2025, 11, 2)),
            ("Date: 2 November 2025", d(2025, 11, 2)),
            ("Date: 02 Nov 2025", d(2025, 11, 2)),
            ("Date: 12/18/2025", d(2025, 12, 18)),
            ("Date: 11/02/2025", d(2025, 11, 2)),
            ("Date: 2025-11-02", d(2025, 11, 2)),
        ] {
            assert_eq!(analyze("x.pdf", text).fields.doc_date, want, "{text}");
            assert_eq!(analyze_in("x.pdf", text, Some("US")).fields.doc_date, want, "{text}");
        }
    }

    #[test]
    fn uk_and_au_dates_read_day_first() {
        let text = "Receipt\nDate: 05/03/2025\nTotal 46.80\n";
        assert_eq!(analyze_in("r.pdf", text, Some("UK")).fields.doc_date, d(2025, 3, 5));
        assert_eq!(analyze_in("r.pdf", text, Some("AU")).fields.doc_date, d(2025, 3, 5));
        assert_eq!(analyze_in("r.pdf", text, Some("US")).fields.doc_date, d(2025, 5, 3));
        assert_eq!(analyze_in("r.pdf", text, Some("CA")).fields.doc_date, d(2025, 5, 3));
        assert_eq!(analyze("r.pdf", text).fields.doc_date, d(2025, 5, 3));
        // With no country, the text's own marks decide.
        for marked in ["Total £46.80", "Total A$46.80", "ABN 51 824 113 902", "Sort code 60-14-22", "VAT reg no. GB 318", "HMRC", "BSB 064-218"] {
            let doc = analyze("r.pdf", &format!("Date: 05/03/2025\n{marked}\n"));
            assert_eq!(doc.fields.doc_date, d(2025, 3, 5), "{marked}");
            assert!(doc.day_first);
        }
        // A date that only works day first makes the whole document day first.
        let doc = analyze("s.pdf", "Date: 04/03/2025\nCard payment 18/03/2025\n");
        assert_eq!(doc.fields.doc_date, d(2025, 3, 4));
        // A US date that only works month first still reads in a UK file.
        assert_eq!(analyze_in("x.pdf", "Date: 12/25/2025", Some("UK")).fields.doc_date, d(2025, 12, 25));
        assert_eq!(parse_known_date("31/03/2025"), d(2025, 3, 31));
        assert_eq!(parse_date_in("05/03/2025", true), d(2025, 3, 5));
        assert_eq!(parse_known_date("5 April 2025"), d(2025, 4, 5));
    }

    #[test]
    fn a_form_date_sits_under_its_label() {
        let text = "Period of payment\n01/07/2024 to 30/06/2025\nSignature of authorised person\nDate\n14/07/2025\n";
        assert_eq!(analyze_in("payg.pdf", text, Some("AU")).fields.doc_date, d(2025, 7, 14));
    }

    #[test]
    fn a_due_date_is_not_the_document_date() {
        let text = "VAT invoice\nDue date: 13/04/2025\nInvoice date: 14/03/2025\n";
        assert_eq!(analyze_in("i.pdf", text, Some("UK")).fields.doc_date, d(2025, 3, 14));
    }

    #[test]
    fn vendor_labels_and_form_boxes() {
        let from = analyze("i.pdf", "VAT invoice\nFrom: Mill Lane Flour Co.\nBill to: Bramble & Rye Bakery Ltd\n");
        assert_eq!(from.fields.vendor.as_deref(), Some("Mill Lane Flour Co"));
        let store = analyze("r.pdf", "STAPLES\nStore: Staples #0417\nTotal $86.40\n");
        assert_eq!(store.fields.vendor.as_deref(), Some("Staples"));
        let w2 = analyze(
            "w2.pdf",
            "b Employer identification number (EIN)\n74-3318206\nc Employer's name, address, and ZIP code\nLakeview Creative Agency\n1180 Lakeview Dr\n",
        );
        assert_eq!(w2.fields.vendor.as_deref(), Some("Lakeview Creative Agency"));
        let payer = analyze("1099.pdf", "PAYER'S name, street address, city or town\nBrightline Media Inc.\n");
        assert_eq!(payer.fields.vendor.as_deref(), Some("Brightline Media Inc"));
        let billed = analyze("a.pdf", "Billed by: Adobe Inc.\nBank: ignored later\n");
        assert_eq!(billed.fields.vendor.as_deref(), Some("Adobe Inc"));
        // A label followed by a date is not a vendor.
        assert_eq!(analyze("s.pdf", "From: 01/07/2024\nTo: 30/06/2025\n").fields.vendor, None);
    }

    #[test]
    fn form_box_values_sit_under_their_labels() {
        let w2 = "1 Wages, tips, other compensation\n$18,400.00\n2 Federal income tax withheld\n$1,104.00\n";
        assert_eq!(analyze("w2.pdf", w2).fields.amount_cents, Some(1_840_000));
        let payg = "TOTAL TAX WITHHELD $18,912.00\nGross payments\n$86,400.00\n";
        assert_eq!(analyze("payg.pdf", payg).fields.amount_cents, Some(8_640_000));
        let stmt = "Total deposits $9,100.00\nEnding balance $8,214.37\nTotal withdrawals $10,765.75\n";
        assert_eq!(analyze("s.pdf", stmt).fields.amount_cents, Some(821_437));
    }

    #[test]
    fn stored_vendor_fills_a_gap_left_by_the_text() {
        let doc = from_stored("IMG_4471.jpg", "", Some("Cedar Street Coffee"));
        assert_eq!(doc.fields.vendor.as_deref(), Some("Cedar Street Coffee"));
        let uk = from_stored_in("r.jpg", "Date: 05/03/2025", None, Some("UK"));
        assert_eq!(uk.fields.doc_date, d(2025, 3, 5));
    }
}
