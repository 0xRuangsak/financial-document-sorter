//! Pull searchable text out of an uploaded file.
//! PDFs use their text layer. Sample images carry their words with them: a PNG
//! in a `clerkbox-text` (or older `vault-text`) tEXt chunk, a JPEG in a comment
//! (COM) segment that starts `clerkbox-text:`. Real phone photos have neither;
//! those are classified from the filename and, when Jev accepts the pixels,
//! from the image.

pub fn text_from_bytes(filename: &str, bytes: &[u8]) -> String {
    let lower = filename.to_ascii_lowercase();
    let text = if lower.ends_with(".pdf") || bytes.starts_with(b"%PDF") {
        pdf_extract::extract_text_from_mem(bytes).unwrap_or_default()
    } else if lower.ends_with(".png") || bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        png_vault_text(bytes).unwrap_or_default()
    } else if lower.ends_with(".jpg") || lower.ends_with(".jpeg") || bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        jpeg_comment_text(bytes).unwrap_or_default()
    } else if is_plain(&lower) {
        String::from_utf8_lossy(bytes).into_owned()
    } else if lower.ends_with(".xlsx") {
        xlsx_text(bytes).unwrap_or_default()
    } else {
        String::new()
    };
    text.replace('\0', "").chars().take(20_000).collect()
}

/// The words in a spreadsheet: every cell's text, sheet by sheet, so a
/// payroll workbook can be searched, sorted, and shown in the file panel.
/// An .xlsx is a zip of XML parts; only the shared strings and the sheets
/// are read, and nothing is evaluated.
pub fn xlsx_text(bytes: &[u8]) -> Option<String> {
    let parts = zip_entries(bytes, |name| {
        name == "xl/sharedStrings.xml" || (name.starts_with("xl/worksheets/sheet") && name.ends_with(".xml"))
    })?;
    let shared: Vec<String> = parts
        .iter()
        .find(|(name, _)| name == "xl/sharedStrings.xml")
        .map(|(_, xml)| xml_runs(xml, "<si>", "</si>"))
        .unwrap_or_default();
    let mut sheets: Vec<&(String, String)> = parts
        .iter()
        .filter(|(name, _)| name.starts_with("xl/worksheets/sheet") && name.ends_with(".xml"))
        .collect();
    sheets.sort_by(|a, b| a.0.cmp(&b.0));
    let mut out = String::new();
    for (_, xml) in sheets {
        for row in xml.split("<row").skip(1) {
            let mut cells = Vec::new();
            for cell in row.split("<c ").skip(1) {
                let head = cell.split('>').next().unwrap_or("");
                let value = between(cell, "<v>", "</v>")
                    .or_else(|| between(cell, "<t>", "</t>").or_else(|| between(cell, "<t xml:space=\"preserve\">", "</t>")));
                let Some(value) = value else { continue };
                let text = if head.contains("t=\"s\"") {
                    value.trim().parse::<usize>().ok().and_then(|i| shared.get(i).cloned()).unwrap_or_default()
                } else {
                    unescape(value)
                };
                if !text.is_empty() {
                    cells.push(text);
                }
            }
            if !cells.is_empty() {
                out.push_str(&cells.join("\t"));
                out.push('\n');
            }
            if out.len() >= TEXT_LIMIT {
                return Some(out);
            }
        }
    }
    Some(out)
}

fn between<'a>(s: &'a str, open: &str, close: &str) -> Option<&'a str> {
    let start = s.find(open)? + open.len();
    let end = s[start..].find(close)? + start;
    Some(&s[start..end])
}

/// The text of each <si>…</si> (or similar) element, with its runs joined.
fn xml_runs(xml: &str, open: &str, close: &str) -> Vec<String> {
    xml.split(open)
        .skip(1)
        .map(|item| {
            let item = item.split(close).next().unwrap_or("");
            let mut text = String::new();
            for piece in item.split("<t").skip(1) {
                if let Some(rest) = piece.split_once('>') {
                    text.push_str(&unescape(rest.1.split("</t>").next().unwrap_or("")));
                }
            }
            text
        })
        .collect()
}

fn unescape(s: &str) -> String {
    s.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&apos;", "'").replace("&amp;", "&")
}

/// Text kept from any one file; more is never searched or shown.
const TEXT_LIMIT: usize = 80_000;
/// Most a workbook may inflate to, across all its parts. A small hostile
/// zip can otherwise point many entries at one compressed stream.
const INFLATE_BUDGET: u64 = 16_000_000;

/// The parts of a zip file whose names `wanted` accepts, by name. Stored and
/// deflated entries only; anything else (or a damaged archive) gives None.
/// Each local header is read once, and all parts together inflate to at most
/// INFLATE_BUDGET bytes.
fn zip_entries(bytes: &[u8], wanted: impl Fn(&str) -> bool) -> Option<Vec<(String, String)>> {
    use std::io::Read;
    let u16_at = |at: usize| -> Option<usize> { Some(u16::from_le_bytes(bytes.get(at..at + 2)?.try_into().ok()?) as usize) };
    let u32_at = |at: usize| -> Option<usize> { Some(u32::from_le_bytes(bytes.get(at..at + 4)?.try_into().ok()?) as usize) };
    // The end-of-central-directory record sits in the last 64 KB.
    let floor = bytes.len().saturating_sub(65_557);
    let eocd = (floor..bytes.len().saturating_sub(21)).rev().find(|&i| bytes[i..].starts_with(b"PK\x05\x06"))?;
    let count = u16_at(eocd + 10)?;
    let mut at = u32_at(eocd + 16)?;
    let mut parts = Vec::new();
    let mut seen = Vec::new();
    let mut budget = INFLATE_BUDGET;
    for _ in 0..count.min(500) {
        if !bytes.get(at..)?.starts_with(b"PK\x01\x02") {
            return None;
        }
        let method = u16_at(at + 10)?;
        let compressed = u32_at(at + 20)?;
        let size = u32_at(at + 24)?;
        let name_len = u16_at(at + 28)?;
        let extra_len = u16_at(at + 30)?;
        let comment_len = u16_at(at + 32)?;
        let local = u32_at(at + 42)?;
        let name = String::from_utf8_lossy(bytes.get(at + 46..at.checked_add(46 + name_len)?)?).into_owned();
        at = at.checked_add(46 + name_len + extra_len + comment_len)?;
        if !wanted(&name) || size as u64 > budget || seen.contains(&local) {
            continue;
        }
        seen.push(local);
        let data_at = local.checked_add(30)?.checked_add(u16_at(local + 26)?)?.checked_add(u16_at(local + 28)?)?;
        let raw = bytes.get(data_at..data_at.checked_add(compressed)?)?;
        let xml = match method {
            0 => String::from_utf8_lossy(raw).into_owned(),
            8 => {
                let mut out = Vec::new();
                flate2::read::DeflateDecoder::new(raw).take(budget).read_to_end(&mut out).ok()?;
                String::from_utf8_lossy(&out).into_owned()
            }
            _ => continue,
        };
        budget = budget.saturating_sub(xml.len() as u64);
        parts.push((name, xml));
        if budget == 0 {
            break;
        }
    }
    Some(parts)
}

pub fn is_image(filename: &str, bytes: &[u8]) -> bool {
    let lower = filename.to_ascii_lowercase();
    lower.ends_with(".png")
        || lower.ends_with(".jpg")
        || lower.ends_with(".jpeg")
        || bytes.starts_with(b"\x89PNG\r\n\x1a\n")
        || bytes.starts_with(&[0xFF, 0xD8, 0xFF])
}

fn is_plain(lower: &str) -> bool {
    lower.ends_with(".txt")
        || lower.ends_with(".csv")
        || lower.ends_with(".md")
        || lower.ends_with(".json")
}

/// Read a PNG tEXt chunk whose keyword is `clerkbox-text` or `vault-text`.
pub fn png_vault_text(bytes: &[u8]) -> Option<String> {
    const SIG: &[u8] = b"\x89PNG\r\n\x1a\n";
    if bytes.len() < SIG.len() + 12 || &bytes[..SIG.len()] != SIG {
        return None;
    }
    let mut offset = SIG.len();
    while offset + 12 <= bytes.len() {
        let len = u32::from_be_bytes(bytes[offset..offset + 4].try_into().ok()?) as usize;
        let kind = &bytes[offset + 4..offset + 8];
        let start = offset + 8;
        let end = start.checked_add(len)?;
        if end + 4 > bytes.len() {
            return None;
        }
        if kind == b"tEXt" {
            let data = &bytes[start..end];
            let text = data
                .strip_prefix(b"clerkbox-text\0")
                .or_else(|| data.strip_prefix(b"vault-text\0"));
            if let Some(text) = text {
                let owned = String::from_utf8_lossy(text).into_owned();
                if !owned.trim().is_empty() {
                    return Some(owned);
                }
            }
        }
        if kind == b"IEND" {
            break;
        }
        offset = end + 4;
    }
    None
}

/// Read a JPEG comment (COM, 0xFFFE) segment that starts `clerkbox-text:`.
/// Only the header segments before the image data are walked.
pub fn jpeg_comment_text(bytes: &[u8]) -> Option<String> {
    const PREFIX: &[u8] = b"clerkbox-text:";
    if !bytes.starts_with(&[0xFF, 0xD8]) {
        return None;
    }
    let mut at = 2;
    while at + 4 <= bytes.len() {
        if bytes[at] != 0xFF {
            return None;
        }
        let marker = bytes[at + 1];
        // Fill bytes, and markers that carry no length.
        if marker == 0xFF {
            at += 1;
            continue;
        }
        if marker == 0x01 || (0xD0..=0xD7).contains(&marker) {
            at += 2;
            continue;
        }
        // Start of scan or end of image: no more header segments.
        if marker == 0xDA || marker == 0xD9 {
            return None;
        }
        let len = u16::from_be_bytes([bytes[at + 2], bytes[at + 3]]) as usize;
        if len < 2 {
            return None;
        }
        let data = bytes.get(at + 4..at + 2 + len)?;
        if marker == 0xFE {
            if let Some(text) = data.strip_prefix(PREFIX) {
                let owned = String::from_utf8_lossy(text).trim_start().to_string();
                if !owned.trim().is_empty() {
                    return Some(owned);
                }
            }
        }
        at += 2 + len;
    }
    None
}

/// Whether a stored file may open in the browser tab. Only formats that cannot
/// run script there: PDF, raster images, and plain text. SVG and HTML can, so
/// they download instead.
pub fn safe_inline(mime: &str) -> bool {
    let base = mime.split(';').next().unwrap_or("").trim().to_ascii_lowercase();
    matches!(
        base.as_str(),
        "application/pdf" | "image/png" | "image/jpeg" | "image/gif" | "image/webp" | "text/plain"
    )
}

/// Whether a file is a program rather than a document. A client's tax pile
/// never needs one, and keeping them out means nobody downloads one later.
pub fn is_program(filename: &str, bytes: &[u8]) -> bool {
    const EXTENSIONS: &[&str] = &[
        "exe", "msi", "bat", "cmd", "com", "scr", "ps1", "vbs", "js", "jar", "sh", "app", "dmg", "pkg", "apk", "dll",
    ];
    let lower = filename.to_ascii_lowercase();
    let by_name = lower
        .rsplit_once('.')
        .is_some_and(|(_, ext)| EXTENSIONS.contains(&ext));
    by_name || is_windows_program(bytes) || bytes.starts_with(b"\x7fELF") || bytes.starts_with(&[0xCF, 0xFA, 0xED, 0xFE])
}

/// A Windows program starts "MZ" and points at a "PE" header; checking both
/// keeps a text file that happens to start "MZ" from being turned away.
fn is_windows_program(bytes: &[u8]) -> bool {
    if !bytes.starts_with(b"MZ") || bytes.len() < 0x40 {
        return false;
    }
    let at = u32::from_le_bytes([bytes[0x3c], bytes[0x3d], bytes[0x3e], bytes[0x3f]]) as usize;
    bytes.get(at..at + 4) == Some(b"PE\0\0".as_slice())
}

/// An archive holds other files; Clerkbox files documents one by one, so the
/// person adding it is asked to unpack it first.
pub fn is_archive(filename: &str, bytes: &[u8]) -> bool {
    let lower = filename.to_ascii_lowercase();
    let by_name = lower
        .rsplit_once('.')
        .is_some_and(|(_, ext)| matches!(ext, "zip" | "rar" | "7z" | "tar" | "gz" | "tgz"));
    by_name || bytes.starts_with(b"Rar!") || bytes.starts_with(&[0x37, 0x7A, 0xBC, 0xAF])
}

/// "PDF" when a file says it is a PDF (or a PNG or JPEG photo) by its name
/// but its bytes are not one: a broken download or a renamed file. Better
/// to ask the client again now than to find out at the close.
pub fn damaged_kind(filename: &str, bytes: &[u8]) -> Option<&'static str> {
    let lower = filename.to_ascii_lowercase();
    let ext = lower.rsplit_once('.').map(|(_, ext)| ext)?;
    let head = &bytes[..bytes.len().min(1024)];
    match ext {
        "pdf" if !head.windows(5).any(|w| w == b"%PDF-") => Some("PDF"),
        "png" if !bytes.starts_with(b"\x89PNG\r\n\x1a\n") => Some("PNG image"),
        "jpg" | "jpeg" if !bytes.starts_with(&[0xFF, 0xD8, 0xFF]) => Some("JPEG photo"),
        _ => None,
    }
}

/// Fingerprint of a file's bytes, for spotting a file the client sent twice.
pub fn content_hash(bytes: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    hex::encode(Sha256::digest(bytes))
}

pub fn mime_for(filename: &str, bytes: &[u8]) -> String {
    if bytes.starts_with(b"%PDF") {
        return "application/pdf".into();
    }
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return "image/png".into();
    }
    if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        return "image/jpeg".into();
    }
    let lower = filename.to_ascii_lowercase();
    if lower.ends_with(".txt") || lower.ends_with(".csv") || lower.ends_with(".md") {
        return "text/plain; charset=utf-8".into();
    }
    mime_guess::from_path(filename)
        .first_raw()
        .unwrap_or("application/octet-stream")
        .to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn minimal_pdf(line: &str) -> Vec<u8> {
        let safe = line.replace('\\', "\\\\").replace('(', "\\(").replace(')', "\\)");
        let stream = format!("BT /F1 12 Tf 72 720 Td ({safe}) Tj ET");
        let stream_bytes = stream.as_bytes();
        let objs = [
            b"<< /Type /Catalog /Pages 2 0 R >>".to_vec(),
            b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>".to_vec(),
            b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>".to_vec(),
            {
                let mut c = format!("<< /Length {} >>\nstream\n", stream_bytes.len()).into_bytes();
                c.extend_from_slice(stream_bytes);
                c.extend_from_slice(b"\nendstream");
                c
            },
            b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>".to_vec(),
        ];
        let mut out = b"%PDF-1.4\n".to_vec();
        let mut offsets = vec![0usize];
        for (i, obj) in objs.iter().enumerate() {
            offsets.push(out.len());
            out.extend_from_slice(format!("{} 0 obj\n", i + 1).as_bytes());
            out.extend_from_slice(obj);
            out.extend_from_slice(b"\nendobj\n");
        }
        let xref = out.len();
        out.extend_from_slice(format!("xref\n0 {}\n", objs.len() + 1).as_bytes());
        out.extend_from_slice(b"0000000000 65535 f \n");
        for off in offsets.iter().skip(1) {
            out.extend_from_slice(format!("{off:010} 00000 n \n").as_bytes());
        }
        out.extend_from_slice(
            format!("trailer << /Size {} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n", objs.len() + 1)
                .as_bytes(),
        );
        out
    }

    #[test]
    fn pdf_text_layer_round_trips() {
        let bytes = minimal_pdf("Vendor: Staples");
        let text = text_from_bytes("slip.pdf", &bytes);
        assert!(
            text.contains("Vendor: Staples"),
            "extracted {text:?}"
        );
    }

    #[test]
    fn a_file_that_is_not_what_its_name_says_is_damaged() {
        assert_eq!(damaged_kind("invoice.pdf", b"Not really a pdf"), Some("PDF"));
        assert_eq!(damaged_kind("invoice.pdf", b"\n\n%PDF-1.4 ..."), None);
        assert_eq!(damaged_kind("photo.JPG", b"GIF89a"), Some("JPEG photo"));
        assert_eq!(damaged_kind("scan.png", b"\x89PNG\r\n\x1a\nrest"), None);
        assert_eq!(damaged_kind("notes.txt", b"anything"), None);
        assert_eq!(damaged_kind("no-extension", b"anything"), None);
    }

    #[test]
    fn a_spreadsheet_is_read_cell_by_cell() {
        let bytes = std::fs::read(concat!(env!("CARGO_MANIFEST_DIR"), "/../samples/inbox/mileage_log_2025.xlsx")).unwrap();
        let text = xlsx_text(&bytes).expect("a real workbook");
        assert!(text.contains("Mileage log 2025"), "{text}");
        assert!(text.contains("Total business miles\t1842"), "{text}");
        assert_eq!(xlsx_text(b"PK not really a workbook"), None);
    }

    /// A JPEG header with one COM segment, then the start of scan.
    fn jpeg_with_comment(comment: &[u8]) -> Vec<u8> {
        let mut out = vec![0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10];
        out.extend_from_slice(b"JFIF\0\x01\x01\0\0\x01\0\x01\0\0");
        out.extend_from_slice(&[0xFF, 0xFE]);
        out.extend_from_slice(&((comment.len() + 2) as u16).to_be_bytes());
        out.extend_from_slice(comment);
        out.extend_from_slice(&[0xFF, 0xDA, 0x00, 0x02, 0x12, 0x34, 0xFF, 0xD9]);
        out
    }

    #[test]
    fn a_jpeg_comment_carries_the_photo_text() {
        let bytes = jpeg_with_comment(b"clerkbox-text:CEDAR STREET COFFEE\nTOTAL $14.25\n");
        assert_eq!(jpeg_comment_text(&bytes).as_deref(), Some("CEDAR STREET COFFEE\nTOTAL $14.25\n"));
        assert_eq!(text_from_bytes("IMG_4471.jpg", &bytes), "CEDAR STREET COFFEE\nTOTAL $14.25\n");
        // Another program's comment is not our text.
        assert_eq!(jpeg_comment_text(&jpeg_with_comment(b"Created with GIMP")), None);
        assert_eq!(jpeg_comment_text(b"\xFF\xD8\xFF"), None);
        assert_eq!(jpeg_comment_text(b"not a jpeg"), None);
        // The shipped phone photo reads the same way.
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../samples/inbox/IMG_4471.jpg");
        let text = text_from_bytes("IMG_4471.jpg", &std::fs::read(path).unwrap());
        assert!(text.contains("CEDAR STREET COFFEE"), "{text}");
    }

    #[test]
    fn png_text_chunks_under_either_name() {
        fn png_with(keyword: &[u8], text: &[u8]) -> Vec<u8> {
            let mut out = b"\x89PNG\r\n\x1a\n".to_vec();
            let data = [keyword, b"\0", text].concat();
            out.extend_from_slice(&(data.len() as u32).to_be_bytes());
            out.extend_from_slice(b"tEXt");
            out.extend_from_slice(&data);
            out.extend_from_slice(&[0, 0, 0, 0]);
            out.extend_from_slice(&[0, 0, 0, 0]);
            out.extend_from_slice(b"IEND");
            out.extend_from_slice(&[0, 0, 0, 0]);
            out
        }
        assert_eq!(png_vault_text(&png_with(b"clerkbox-text", b"Receipt")).as_deref(), Some("Receipt"));
        assert_eq!(png_vault_text(&png_with(b"vault-text", b"Receipt")).as_deref(), Some("Receipt"));
        assert_eq!(png_vault_text(&png_with(b"Comment", b"Receipt")), None);
    }

    #[test]
    fn archives_are_asked_to_be_unpacked() {
        assert!(is_archive("statements.zip", b"PK\x03\x04"));
        assert!(is_archive("year.RAR", b"anything"));
        assert!(!is_archive("statement.pdf", b"%PDF-1.4"));
        // An .xlsx is a zip inside, but it is a document.
        assert!(!is_archive("floorplan.xlsx", b"PK\x03\x04"));
    }

    #[test]
    fn programs_are_not_documents() {
        assert!(is_program("setup.exe", b"anything"));
        assert!(is_program("Invoice.PDF.bat", b"echo"));
        let mut pe = vec![0u8; 0x48];
        pe[..2].copy_from_slice(b"MZ");
        pe[0x3c] = 0x40;
        pe[0x40..0x44].copy_from_slice(b"PE\0\0");
        assert!(is_program("invoice.pdf", &pe));
        assert!(!is_program("mz-clinic.txt", b"MZ Clinic, invoice 22, paid in full, thank you for your business."));
        assert!(!is_program("invoice.pdf", b"%PDF-1.4"));
        assert!(!is_program("notes.txt", b"Meet the landlord"));
        assert!(!is_program("no-extension", b"plain words"));
    }

    #[test]
    fn same_bytes_same_hash_whatever_the_name() {
        assert_eq!(content_hash(b"receipt"), content_hash(b"receipt"));
        assert_ne!(content_hash(b"receipt"), content_hash(b"receipt "));
        assert_eq!(content_hash(b"").len(), 64);
    }

    #[test]
    fn only_inert_types_open_inline() {
        assert!(safe_inline("application/pdf"));
        assert!(safe_inline("image/png"));
        assert!(safe_inline("text/plain; charset=utf-8"));
        assert!(!safe_inline("text/html"));
        assert!(!safe_inline("image/svg+xml"));
        assert!(!safe_inline("application/javascript"));
        assert!(!safe_inline(&mime_for("invoice.html", b"<script>")));
        assert!(!safe_inline(&mime_for("logo.svg", b"<svg onload=x>")));
    }

    #[test]
    fn plain_text_and_unknown_types() {
        assert_eq!(
            text_from_bytes("note.txt", b"Please call the landlord"),
            "Please call the landlord"
        );
        assert_eq!(text_from_bytes("weird.docx", b"PK not really"), "");
        assert_eq!(
            mime_for("weird.docx", b"PK"),
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        );
        assert_eq!(mime_for("blob.bin", b"\x00\x01"), "application/octet-stream");
    }
}
