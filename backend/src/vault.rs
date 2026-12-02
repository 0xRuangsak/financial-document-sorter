//! The smart vault: a client's checklist, the firm's share links, and the
//! public share page a client opens from that link.
//!
//! A share link carries a random token. Only its SHA-256 is stored, the page
//! answers for one client only, and a revoked link stops working at once. The
//! client sees the checklist, the files the firm marked ready, and an upload
//! box that drops files into that client's inbox. It never sees other
//! clients, the firm's folders, or anything not marked ready.
//!
//! The client's page keeps the token in its address fragment (`#/share/…`,
//! never sent to a server) and sends it to the API in the `X-Share-Token`
//! header, so it never appears in a request path or an access log. A link
//! stops working when it is turned off or when it expires.

use crate::{
    clean_filename, ensure_client, receive_files, record_of, serve_file, AppError, AppState, DocumentRow,
};
use axum::async_trait;
use axum::extract::{FromRequestParts, Multipart, Path, State};
use axum::http::request::Parts;
use axum::http::StatusCode;
use axum::response::Response;
use axum::Json;
use chrono::{DateTime, Utc};
use clerkbox_api::records::{self, Arrival, ChecklistStatus};
use clerkbox_api::security::{new_token, plausible_token, token_hash, ShareLifetime, SHARE_TOKEN_HEADER};
use serde::Deserialize;
use serde_json::{json, Value};
use sqlx::PgPool;
use uuid::Uuid;

/// The share token from the `X-Share-Token` header. A request without one
/// is refused with 401 before anything is looked up.
pub(crate) struct ShareToken(pub String);

#[async_trait]
impl<S: Send + Sync> FromRequestParts<S> for ShareToken {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, _state: &S) -> Result<Self, Self::Rejection> {
        let token = parts
            .headers
            .get(SHARE_TOKEN_HEADER)
            .and_then(|value| value.to_str().ok())
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .ok_or(AppError::Unauthorized)?;
        Ok(ShareToken(token.to_string()))
    }
}

/// The practice's name on the client's share page.
pub fn firm_name() -> String {
    std::env::var("FIRM_NAME")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Fernhill Tax & Bookkeeping".into())
}

#[derive(sqlx::FromRow)]
struct ChecklistRow {
    id: Uuid,
    label: String,
    doc_type: String,
}

/// The client's request list, each item marked received, needs review or
/// missing from the documents that have arrived (inbox included).
async fn checklist(db: &PgPool, client_id: Uuid, tax_year: i32) -> Result<Vec<Value>, AppError> {
    let items = sqlx::query_as::<_, ChecklistRow>(
        "SELECT id, label, doc_type FROM checklist_items WHERE client_id = $1 ORDER BY position, created_at",
    )
    .bind(client_id)
    .fetch_all(db)
    .await?;
    let docs = sqlx::query_as::<_, DocumentRow>(
        "SELECT * FROM documents WHERE client_id = $1 AND origin <> 'firm' ORDER BY filename",
    )
    .bind(client_id)
    .fetch_all(db)
    .await?;
    let typed: Vec<(&DocumentRow, Option<&'static str>)> =
        docs.iter().map(|row| (row, record_of(row, Some(tax_year)).doc_type)).collect();
    let arrivals: Vec<Arrival> = typed
        .iter()
        .map(|(row, doc_type)| Arrival {
            doc_type: *doc_type,
            filed: row.folder_slug != "inbox",
            needs_review: row.needs_review,
        })
        .collect();
    Ok(items
        .iter()
        .map(|item| {
            let status = records::checklist_status(&item.doc_type, &arrivals);
            let files: Vec<Value> = typed
                .iter()
                .filter(|(_, doc_type)| *doc_type == Some(item.doc_type.as_str()))
                .map(|(row, _)| json!({ "id": row.id, "filename": row.filename, "needsReview": row.needs_review, "filed": row.folder_slug != "inbox" }))
                .collect();
            json!({ "id": item.id, "label": item.label, "docType": item.doc_type, "status": status, "files": files })
        })
        .collect())
}

fn tally(items: &[Value]) -> Value {
    let count = |status: ChecklistStatus| {
        let want = serde_json::to_value(status).unwrap_or_default();
        items.iter().filter(|item| item["status"] == want).count()
    };
    json!({
        "received": count(ChecklistStatus::Received),
        "needsReview": count(ChecklistStatus::NeedsReview),
        "missing": count(ChecklistStatus::Missing),
    })
}

async fn client_tax_year(db: &PgPool, client_id: Uuid) -> Result<i32, AppError> {
    sqlx::query_scalar::<_, i32>("SELECT tax_year FROM clients WHERE id = $1")
        .bind(client_id)
        .fetch_optional(db)
        .await?
        .ok_or(AppError::NotFound)
}

pub async fn client_checklist(
    State(state): State<AppState>,
    Path(client_id): Path<Uuid>,
) -> Result<Json<Value>, AppError> {
    let tax_year = client_tax_year(&state.db, client_id).await?;
    let items = checklist(&state.db, client_id, tax_year).await?;
    Ok(Json(json!({ "items": items, "counts": tally(&items) })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RenameBody {
    /// The name to keep; null or blank goes back to the original name.
    display_name: Option<String>,
}

/// Keep Clerkbox's suggested name, or type another. The stored file and its
/// original name are untouched; this is the name the vault shows and the
/// client downloads.
pub async fn rename_document(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(body): Json<RenameBody>,
) -> Result<Json<Value>, AppError> {
    let name = body.display_name.as_deref().map(clean_filename).filter(|n| !n.trim().is_empty() && n != "upload");
    if body.display_name.as_deref().is_some_and(|n| !n.trim().is_empty()) && name.is_none() {
        return Err(AppError::BadRequest("Use letters, numbers and dots for the name".into()));
    }
    let row = sqlx::query_as::<_, DocumentRow>("UPDATE documents SET display_name = $2 WHERE id = $1 RETURNING *")
        .bind(id)
        .bind(name)
        .fetch_optional(&state.db)
        .await?
        .ok_or(AppError::NotFound)?;
    Ok(Json(serde_json::to_value(crate::document_dto(&row)).unwrap_or_default()))
}

#[derive(Deserialize)]
pub struct ReadyBody {
    ready: bool,
}

/// Mark a file ready for the client: it appears under "Ready for you" on
/// every open share of that client.
pub async fn set_ready(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(body): Json<ReadyBody>,
) -> Result<Json<Value>, AppError> {
    let row = sqlx::query_as::<_, DocumentRow>(
        "UPDATE documents SET ready_for_client = $2 WHERE id = $1 AND folder_slug <> 'inbox' RETURNING *",
    )
    .bind(id)
    .bind(body.ready)
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| AppError::BadRequest("Only a filed document can be shared with the client".into()))?;
    Ok(Json(serde_json::to_value(crate::document_dto(&row)).unwrap_or_default()))
}

#[derive(sqlx::FromRow)]
struct ShareRow {
    id: Uuid,
    created_at: DateTime<Utc>,
    revoked_at: Option<DateTime<Utc>>,
    last_opened_at: Option<DateTime<Utc>>,
    expires_at: Option<DateTime<Utc>>,
}

const SHARE_COLUMNS: &str = "id, created_at, revoked_at, last_opened_at, expires_at";

fn share_json(row: &ShareRow) -> Value {
    json!({
        "id": row.id,
        "createdAt": row.created_at,
        "revokedAt": row.revoked_at,
        "lastOpenedAt": row.last_opened_at,
        "expiresAt": row.expires_at,
        "expired": row.revoked_at.is_none() && row.expires_at.is_some_and(|at| at <= Utc::now()),
        "active": clerkbox_api::security::share_is_open(row.revoked_at, row.expires_at, Utc::now()),
    })
}

/// The client's share links, newest first. Tokens are never shown again
/// after they are made.
pub async fn list_shares(
    State(state): State<AppState>,
    Path(client_id): Path<Uuid>,
) -> Result<Json<Value>, AppError> {
    ensure_client(&state.db, client_id).await?;
    let rows = sqlx::query_as::<_, ShareRow>(
        &format!("SELECT {SHARE_COLUMNS} FROM client_shares WHERE client_id = $1 ORDER BY created_at DESC"),
    )
    .bind(client_id)
    .fetch_all(&state.db)
    .await?;
    Ok(Json(json!({ "shares": rows.iter().map(share_json).collect::<Vec<_>>() })))
}

#[derive(Deserialize, Default)]
pub struct CreateShareBody {
    /// 7, 30 or 90 days; 0 for "until turned off"; absent for 30 days.
    days: Option<u32>,
}

/// Make a new link. The token is in this answer only.
pub async fn create_share(
    State(state): State<AppState>,
    Path(client_id): Path<Uuid>,
    body: Option<Json<CreateShareBody>>,
) -> Result<(StatusCode, Json<Value>), AppError> {
    ensure_client(&state.db, client_id).await?;
    let lifetime = ShareLifetime::from_days(body.map(|Json(b)| b).unwrap_or_default().days).map_err(AppError::BadRequest)?;
    let token = new_token();
    let row = sqlx::query_as::<_, ShareRow>(&format!(
        "INSERT INTO client_shares (client_id, token_hash, expires_at) VALUES ($1, $2, $3) RETURNING {SHARE_COLUMNS}"
    ))
    .bind(client_id)
    .bind(token_hash(&token))
    .bind(lifetime.expires_at(Utc::now()))
    .fetch_one(&state.db)
    .await?;
    let mut share = share_json(&row);
    share["token"] = json!(token);
    share["path"] = json!(format!("/#/share/{token}"));
    Ok((StatusCode::CREATED, Json(share)))
}

pub async fn revoke_share(State(state): State<AppState>, Path(id): Path<Uuid>) -> Result<Json<Value>, AppError> {
    let row = sqlx::query_as::<_, ShareRow>(
&format!("UPDATE client_shares SET revoked_at = COALESCE(revoked_at, now()) WHERE id = $1 RETURNING {SHARE_COLUMNS}"),
    )
    .bind(id)
    .fetch_optional(&state.db)
    .await?
    .ok_or(AppError::NotFound)?;
    Ok(Json(share_json(&row)))
}

/// The client a live token opens. A wrong, malformed, revoked or expired
/// token is the same "not found", so the page cannot be used to probe for links.
async fn shared_client(db: &PgPool, token: &str) -> Result<(Uuid, String, i32), AppError> {
    if !plausible_token(token) {
        return Err(AppError::NotFound);
    }
    let row = sqlx::query_as::<_, (Uuid, Uuid, String, i32)>(
        "SELECT s.id, c.id, c.name, c.tax_year FROM client_shares s JOIN clients c ON c.id = s.client_id
         WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND (s.expires_at IS NULL OR s.expires_at > now())",
    )
    .bind(token_hash(token))
    .fetch_optional(db)
    .await?
    .ok_or(AppError::NotFound)?;
    sqlx::query("UPDATE client_shares SET last_opened_at = now() WHERE id = $1")
        .bind(row.0)
        .execute(db)
        .await?;
    Ok((row.1, row.2, row.3))
}

/// What the client sees: who shared it, the checklist (labels and status
/// only, no file names of the firm's), the files marked ready, and how many
/// files they have sent so far.
pub async fn share_view(State(state): State<AppState>, ShareToken(token): ShareToken) -> Result<Json<Value>, AppError> {
    let (client_id, client_name, tax_year) = shared_client(&state.db, &token).await?;
    let items = checklist(&state.db, client_id, tax_year).await?;
    let list: Vec<Value> = items
        .iter()
        .map(|item| json!({ "label": item["label"], "status": item["status"] }))
        .collect();
    let ready = sqlx::query_as::<_, DocumentRow>(
        "SELECT * FROM documents WHERE client_id = $1 AND ready_for_client AND folder_slug <> 'inbox' ORDER BY sorted_at DESC NULLS LAST",
    )
    .bind(client_id)
    .fetch_all(&state.db)
    .await?;
    let sent = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM documents WHERE client_id = $1 AND origin = 'client-share'",
    )
    .bind(client_id)
    .fetch_one(&state.db)
    .await?;
    Ok(Json(json!({
        "clientName": client_name,
        "firmName": firm_name(),
        "taxYear": tax_year,
        "checklist": list,
        "counts": tally(&items),
        "ready": ready.iter().map(|row| json!({
            "id": row.id,
            "name": row.display_name.clone().unwrap_or_else(|| row.filename.clone()),
            "byteSize": row.byte_size,
        })).collect::<Vec<_>>(),
        "sentCount": sent,
    })))
}

/// Download a file the firm marked ready, and only that.
pub async fn share_download(
    State(state): State<AppState>,
    ShareToken(token): ShareToken,
    Path(id): Path<Uuid>,
) -> Result<Response, AppError> {
    let (client_id, _, _) = shared_client(&state.db, &token).await?;
    let row = sqlx::query_as::<_, DocumentRow>(
        "SELECT * FROM documents WHERE id = $1 AND client_id = $2 AND ready_for_client AND folder_slug <> 'inbox'",
    )
    .bind(id)
    .bind(client_id)
    .fetch_optional(&state.db)
    .await?
    .ok_or(AppError::NotFound)?;
    let name = row.display_name.clone().unwrap_or_else(|| row.filename.clone());
    serve_file(&row.storage_path, &row.mime, Some(&name)).await
}

/// The client sends files: they land in the firm's inbox for that client,
/// marked as sent through the share. The answer says how many arrived and why
/// any were refused, but never names another client.
pub async fn share_upload(
    State(state): State<AppState>,
    ShareToken(token): ShareToken,
    multipart: Multipart,
) -> Result<Json<Value>, AppError> {
    let (client_id, _, _) = shared_client(&state.db, &token).await?;
    let result = receive_files(&state, client_id, multipart, "client-share").await?;
    let count = |key: &str| result[key].as_array().map_or(0, Vec::len);
    Ok(Json(json!({
        "added": count("added"),
        "alreadySent": count("duplicates"),
        "rejected": result["rejected"],
    })))
}

