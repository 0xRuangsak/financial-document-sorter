//! Jev (typesafe.ai) System One client.
//!
//! Folder classification is one Choice. A companion Noul asks whether the
//! document sits cleanly in a single folder. Vendor, total, and document date
//! are Choices over spans a regex already found (pre-parsed extraction): the
//! model picks, code copies the span and parses it. Nothing is generated.

use crate::decide::AiAnswer;
use crate::extract::{parse_date_in, parse_money, DocText};
use crate::taxonomy::{self, FOLDERS};
use base64::Engine;
use image::GenericImageView;
use serde_json::{json, Map, Value};
use std::collections::BTreeMap;
use std::time::Duration;

const ENDPOINT: &str = "https://api.typesafe.ai/v1/systemone";

#[derive(Debug, Clone)]
pub struct JevClient {
    http: reqwest::Client,
    api_key: String,
    model: String,
}

#[derive(Debug, thiserror::Error)]
pub enum JevError {
    #[error("Jev request failed ({status})")]
    Status { status: u16 },
    #[error("Jev response was not usable")]
    BadResponse,
    #[error("Jev could not be reached")]
    Network,
}

impl JevClient {
    pub fn new(api_key: String, model: String) -> Self {
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(45))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());
        Self {
            http,
            api_key,
            model,
        }
    }

    pub async fn classify(&self, doc: &DocText, image: Option<&[u8]>) -> Result<AiAnswer, JevError> {
        let prepared = image.and_then(prepare_image);
        let built = build_request(&self.model, doc, prepared.as_deref());
        let mut request = self
            .http
            .post(ENDPOINT)
            .bearer_auth(&self.api_key)
            .header("content-type", "application/json");
        if built.has_image {
            request = request.header("TypeSafe-Danger-Zone-Images", "true");
        }
        let response = send_with_one_retry(request, &built.body).await?;
        let status = response.status();
        let bytes = response.bytes().await.map_err(|_| JevError::Network)?;
        if !status.is_success() {
            let snippet: String = String::from_utf8_lossy(&bytes).chars().take(240).collect();
            tracing::warn!(status = status.as_u16(), body = %snippet, "jev classification failed");
            return Err(JevError::Status {
                status: status.as_u16(),
            });
        }
        let value: Value = serde_json::from_slice(&bytes).map_err(|_| JevError::BadResponse)?;
        interpret(doc, &value, &built, prepared.is_some())
    }
}

struct BuiltRequest {
    body: Value,
    has_image: bool,
    vendors: BTreeMap<String, String>,
    amounts: BTreeMap<String, String>,
    dates: BTreeMap<String, String>,
}

fn build_request(model: &str, doc: &DocText, image_png: Option<&[u8]>) -> BuiltRequest {
    let mut questions = Map::new();
    let mut criteria = Map::new();
    for folder in FOLDERS {
        criteria.insert(folder.slug.into(), json!(folder.criteria));
    }
    questions.insert(
        "folder".into(),
        json!({
            "type": "choice",
            "instructions": "Which work folder should this client document be filed in for year-end tax preparation? The client is a small business in the United States, the United Kingdom, Canada or Australia, and the document is in English. Use the filename, the text, and the page image when one is attached.",
            "criteria": criteria,
        }),
    );
    questions.insert(
        "belongs".into(),
        json!({
            "type": "noul",
            "instructions": "The document fits cleanly in one work folder, with no close second folder.",
        }),
    );

    let vendors = keyed(&doc.fields.vendor_candidates, "v");
    if !vendors.is_empty() {
        questions.insert(
            "vendor".into(),
            json!({
                "type": "choice",
                "instructions": "Which candidate is the vendor, merchant, or supplier named on the document? Choose none if none of them is.",
                "criteria": choice_criteria(&vendors, "None of these is the vendor or supplier."),
            }),
        );
    }
    let amounts = keyed(&doc.fields.amount_candidates, "a");
    if !amounts.is_empty() {
        questions.insert(
            "amount".into(),
            json!({
                "type": "choice",
                "instructions": "Which candidate is the document total the firm should record (total due, amount due, the receipt total, or the main figure on a tax form or statement), not a subtotal, a sales tax, VAT or GST line, or a balance that is not the total?",
                "criteria": choice_criteria(&amounts, "None of these is the total to record."),
            }),
        );
    }
    let dates = keyed(&doc.fields.date_candidates, "d");
    if !dates.is_empty() {
        questions.insert(
            "docdate".into(),
            json!({
                "type": "choice",
                "instructions": "Which candidate is the document date (invoice date, receipt date, statement date, or form date), not a due date or an unrelated date? Dates may be written month first (US) or day first (UK, Australia).",
                "criteria": choice_criteria(&dates, "None of these is the document date."),
            }),
        );
    }

    let text: String = doc.text.chars().take(12_000).collect();
    let mut state = Map::new();
    state.insert("filename".into(), json!(doc.filename));
    state.insert("text".into(), json!(text));
    let mut assets = Map::new();
    let has_image = if let Some(png) = image_png {
        let reference = "page-image-9f3c2a";
        state.insert("page".into(), json!(reference));
        assets.insert(
            reference.into(),
            json!({
                "type": "image",
                "format": "png",
                "data_base64": base64::engine::general_purpose::STANDARD.encode(png),
            }),
        );
        true
    } else {
        false
    };

    let mut body = json!({
        "model": model,
        "state": state,
        "questions": questions,
    });
    if has_image {
        body.as_object_mut()
            .expect("request object")
            .insert("assets".into(), Value::Object(assets));
    }
    BuiltRequest {
        body,
        has_image,
        vendors,
        amounts,
        dates,
    }
}

fn keyed(values: &[String], prefix: &str) -> BTreeMap<String, String> {
    values
        .iter()
        .take(8)
        .enumerate()
        .map(|(i, value)| (format!("{prefix}{i}"), value.clone()))
        .collect()
}

fn choice_criteria(options: &BTreeMap<String, String>, none_help: &str) -> Map<String, Value> {
    let mut map = Map::new();
    for (key, value) in options {
        map.insert(key.clone(), json!(value));
    }
    map.insert("none".into(), json!(none_help));
    map
}

async fn send_with_one_retry(
    request: reqwest::RequestBuilder,
    body: &Value,
) -> Result<reqwest::Response, JevError> {
    let first = request
        .try_clone()
        .ok_or(JevError::Network)?
        .json(body)
        .send()
        .await
        .map_err(|_| JevError::Network)?;
    if matches!(first.status().as_u16(), 429 | 500 | 502 | 503 | 504) {
        tokio::time::sleep(Duration::from_millis(700)).await;
        return request.json(body).send().await.map_err(|_| JevError::Network);
    }
    Ok(first)
}

fn interpret(
    doc: &DocText,
    value: &Value,
    built: &BuiltRequest,
    used_image: bool,
) -> Result<AiAnswer, JevError> {
    let answers = value.get("answers").ok_or(JevError::BadResponse)?;
    let folder_ans = answers.get("folder").ok_or(JevError::BadResponse)?;
    let folder = folder_ans
        .get("choice")
        .and_then(|v| v.as_str())
        .ok_or(JevError::BadResponse)?
        .to_string();
    if !taxonomy::is_folder(&folder) {
        return Err(JevError::BadResponse);
    }
    let confidence = folder_ans
        .get("confidence")
        .and_then(|v| v.as_f64())
        .unwrap_or(0.0) as f32;
    let probabilities = folder_ans
        .get("probabilities")
        .cloned()
        .unwrap_or_else(|| json!({}));
    let belongs_noul = answers
        .get("belongs")
        .and_then(|a| a.get("noul"))
        .and_then(|v| v.as_f64())
        .map(|n| n as f32);
    let model = value
        .get("model")
        .and_then(|v| v.as_str())
        .unwrap_or("jev")
        .to_string();

    let picked_vendor = pick_span(answers, "vendor", &built.vendors);
    let picked_amount = pick_span(answers, "amount", &built.amounts).and_then(|raw| parse_money(&raw));
    // A slashed date reads the document's way: 05/03/2025 is 5 March on a
    // UK or Australian document and May 3 on a US one.
    let picked_date = pick_span(answers, "docdate", &built.dates).and_then(|raw| parse_date_in(&raw, doc.day_first));

    Ok(AiAnswer {
        folder,
        confidence,
        probabilities,
        model,
        belongs_noul,
        vendor: picked_vendor,
        amount_cents: picked_amount,
        doc_date: picked_date,
        used_image,
    })
}

fn pick_span(answers: &Value, question: &str, options: &BTreeMap<String, String>) -> Option<String> {
    let choice = answers.get(question)?.get("choice")?.as_str()?;
    if choice == "none" {
        return None;
    }
    options.get(choice).cloned()
}

/// Scale or pad a PNG/JPEG so Jev's image limits accept it.
/// Returns PNG bytes. Images that cannot be made to fit are skipped.
pub fn prepare_image(bytes: &[u8]) -> Option<Vec<u8>> {
    let img = image::load_from_memory(bytes).ok()?;
    let (w, h) = img.dimensions();
    if w == 0 || h == 0 {
        return None;
    }
    let max_side = w.max(h) as f32;
    let scale = if max_side > 1568.0 { 1568.0 / max_side } else { 1.0 };
    let mut img = if scale < 1.0 {
        let nw = ((w as f32) * scale).round().max(1.0) as u32;
        let nh = ((h as f32) * scale).round().max(1.0) as u32;
        img.resize(nw, nh, image::imageops::FilterType::Triangle)
    } else {
        img
    };
    let (w, h) = img.dimensions();
    if w < 280 || h < 280 {
        let cw = w.max(280);
        let ch = h.max(280);
        if cw > 1568 || ch > 1568 || (cw as u64) * (ch as u64) > 2_458_624 {
            return None;
        }
        let mut canvas = image::RgbaImage::from_pixel(cw, ch, image::Rgba([255, 255, 255, 255]));
        image::imageops::overlay(&mut canvas, &img.to_rgba8(), 0, 0);
        img = image::DynamicImage::ImageRgba8(canvas);
    }
    let (w, h) = img.dimensions();
    let area = (w as u64) * (h as u64);
    if !(280..=1568).contains(&w) || !(280..=1568).contains(&h) || !(78_400..=2_458_624).contains(&area)
    {
        return None;
    }
    let mut buf = std::io::Cursor::new(Vec::new());
    img.write_to(&mut buf, image::ImageFormat::Png).ok()?;
    Some(buf.into_inner())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::extract::analyze;
    use chrono::NaiveDate;
    use serde_json::json;

    #[test]
    fn interprets_a_choice_and_copies_the_picked_span() {
        let doc = analyze(
            "slip.pdf",
            "Vendor: Staples\nSubtotal: $80.00\nTotal: $86.40\nDate: November 2, 2025\n",
        );
        let built = build_request("jev-latest", &doc, None);
        assert!(!built.has_image);
        let body = json!({
            "model": "jev-1.14.0",
            "answers": {
                "folder": {
                    "type": "choice",
                    "choice": "receipts",
                    "confidence": 0.98,
                    "probabilities": {"receipts": 0.98, "expenses": 0.02}
                },
                "belongs": {"type": "noul", "noul": 0.45},
                "vendor": {"type": "choice", "choice": "v0", "confidence": 1.0},
                "amount": {"type": "choice", "choice": "a1", "confidence": 0.9},
                "docdate": {"type": "choice", "choice": "d0", "confidence": 0.95}
            }
        });
        let ai = interpret(&doc, &body, &built, false).unwrap();
        assert_eq!(ai.folder, "receipts");
        assert_eq!(ai.model, "jev-1.14.0");
        assert_eq!(ai.vendor.as_deref(), Some("Staples"));
        assert_eq!(ai.amount_cents, Some(8_640));
        assert_eq!(ai.doc_date, Some(NaiveDate::from_ymd_opt(2025, 11, 2).unwrap()));
        assert!((ai.belongs_noul.unwrap() - 0.45).abs() < 0.001);
    }

    #[test]
    fn none_leaves_the_field_empty() {
        let doc = analyze("note.txt", "No amounts here.");
        let built = build_request("jev-latest", &doc, None);
        let body = json!({
            "model": "jev-1.14.0",
            "answers": {
                "folder": {"choice": "other", "confidence": 0.4, "probabilities": {"other": 0.4}},
                "belongs": {"noul": 0.1},
                "vendor": {"choice": "none"}
            }
        });
        let ai = interpret(&doc, &body, &built, false).unwrap();
        assert_eq!(ai.folder, "other");
        assert!(ai.vendor.is_none());
    }

    #[test]
    fn unknown_folder_is_rejected() {
        let doc = analyze("a.pdf", "Invoice");
        let built = build_request("jev-latest", &doc, None);
        let body = json!({
            "model": "jev-1.14.0",
            "answers": {"folder": {"choice": "mystery", "confidence": 0.2}}
        });
        assert!(interpret(&doc, &body, &built, false).is_err());
    }

    #[test]
    fn a_picked_date_reads_the_documents_way() {
        let doc = crate::extract::analyze_in("r.pdf", "Receipt\nDate: 05/03/2025\nTotal £46.80\n", Some("UK"));
        let built = build_request("jev-latest", &doc, None);
        let body = json!({
            "model": "jev-1.14.0",
            "answers": {
                "folder": {"choice": "receipts", "confidence": 0.9},
                "docdate": {"choice": "d0", "confidence": 0.9}
            }
        });
        let ai = interpret(&doc, &body, &built, false).unwrap();
        assert_eq!(ai.doc_date, NaiveDate::from_ymd_opt(2025, 3, 5));
        let prompt = built.body["questions"]["folder"]["instructions"].as_str().unwrap();
        assert!(prompt.contains("United Kingdom") && prompt.contains("Australia"), "{prompt}");
    }
}
