//! Vault HTTP server. Classification rules live in the library crate and are
//! covered by `cargo test`. This file is the Postgres, file, and Jev wiring.

use axum::extract::{DefaultBodyLimit, Multipart, Path, Query, State};
use axum::http::{header, StatusCode};
use axum::response::sse::{Event, KeepAlive, Sse};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use chrono::{DateTime, NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sqlx::postgres::PgPoolOptions;
use sqlx::{PgPool, Row};
use std::path::{Path as FsPath, PathBuf};
use std::time::Duration;
use tokio::io::AsyncWriteExt;
use tokio_stream::wrappers::ReceiverStream;
use tokio_stream::StreamExt;
use tower_http::cors::CorsLayer;
use tower_http::trace::TraceLayer;
use uuid::Uuid;
use vault_api::decide::{self, Decision};
use vault_api::extract::{self, DocText};
use vault_api::ingest::{self, is_image};
use vault_api::jev::JevClient;
use vault_api::rules::{self, Rule, RuleField, RuleOp};
use vault_api::taxonomy::{self, FOLDERS};

const MAX_FILE_BYTES: usize = 12 * 1024 * 1024;
const MAX_FILES: usize = 25;

#[derive(Clone)]
struct AppState {
    db: PgPool,
    jev: Option<JevClient>,
    data_dir: PathBuf,
    samples_dir: PathBuf,
}

#[derive(Debug, thiserror::Error)]
enum AppError {
    #[error("not found")]
    NotFound,
    #[error("{0}")]
    BadRequest(String),
    #[error(transparent)]
    Sql(#[from] sqlx::Error),
    #[error(transparent)]
    Io(#[from] std::io::Error),
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        let (status, message) = match &self {
            AppError::NotFound => (StatusCode::NOT_FOUND, "Not found".to_string()),
            AppError::BadRequest(message) => (StatusCode::BAD_REQUEST, message.clone()),
            other => {
                tracing::error!(error = %other, "request failed");
                (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "Something went wrong".into(),
                )
            }
        };
        (status, Json(json!({ "error": message }))).into_response()
    }
}

#[derive(Debug, sqlx::FromRow)]
struct ClientRow {
    id: Uuid,
    code: String,
    name: String,
    preparer: String,
    tax_year: i32,
}

#[derive(Debug, sqlx::FromRow)]
struct DocumentRow {
    id: Uuid,
    client_id: Uuid,
    folder_slug: String,
    filename: String,
    mime: String,
    byte_size: i64,
    #[allow(dead_code)]
    storage_path: String,
    text_content: String,
    vendor: Option<String>,
    amount_cents: Option<i64>,
    doc_date: Option<NaiveDate>,
    confidence: f32,
    classifier: String,
    rule_id: Option<Uuid>,
    rule_name: Option<String>,
    detail: Option<String>,
    needs_review: bool,
    belongs_noul: Option<f32>,
    model: Option<String>,
    probabilities: Option<Value>,
    origin: String,
    created_at: DateTime<Utc>,
}

#[derive(Debug, sqlx::FromRow)]
struct RuleRow {
    id: Uuid,
    client_id: Option<Uuid>,
    name: String,
    field: String,
    operator: String,
    pattern: String,
    folder_slug: String,
    priority: i32,
    saved_search: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ClientDto {
    id: Uuid,
    code: String,
    name: String,
    preparer: String,
    tax_year: i32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DocumentDto {
    id: Uuid,
    client_id: Uuid,
    folder_slug: String,
    filename: String,
    mime: String,
    byte_size: i64,
    vendor: Option<String>,
    amount_cents: Option<i64>,
    doc_date: Option<NaiveDate>,
    confidence: f32,
    classifier: String,
    rule_id: Option<Uuid>,
    rule_name: Option<String>,
    detail: String,
    needs_review: bool,
    belongs_noul: Option<f32>,
    model: Option<String>,
    probabilities: Option<Value>,
    origin: String,
    excerpt: String,
    created_at: DateTime<Utc>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RuleDto {
    id: Uuid,
    client_id: Option<Uuid>,
    name: String,
    field: String,
    operator: String,
    pattern: String,
    folder_slug: String,
    priority: i32,
    saved_search: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DocQuery {
    q: Option<String>,
    folder: Option<String>,
    rule: Option<Uuid>,
    review: Option<bool>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct MoveBody {
    folder_slug: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct NewRuleBody {
    name: String,
    client_id: Option<Uuid>,
    field: String,
    operator: String,
    pattern: String,
    folder_slug: String,
    priority: Option<i32>,
    saved_search: Option<bool>,
}

#[derive(Deserialize)]
struct Manifest {
    clients: Vec<ManifestClient>,
    library: Vec<ManifestFile>,
    rules: Vec<ManifestRule>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ManifestClient {
    code: String,
    name: String,
    preparer: String,
    tax_year: i32,
}

#[derive(Deserialize)]
struct ManifestFile {
    client: String,
    file: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ManifestRule {
    name: String,
    field: String,
    operator: String,
    pattern: String,
    folder: String,
    priority: i32,
    saved_search: bool,
    #[serde(default)]
    client: Option<String>,
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "vault_api=info,tower_http=info".into()),
        )
        .init();

    let database_url = std::env::var("DATABASE_URL").unwrap_or_else(|_| {
        "postgres://vault:vault@127.0.0.1:5432/vault?sslmode=disable".into()
    });
    let jev_key = std::env::var("JEV_API_KEY")
        .ok()
        .map(|k| k.trim().to_string())
        .filter(|k| !k.is_empty() && !k.contains("your-key"));
    let jev_model = std::env::var("JEV_MODEL").unwrap_or_else(|_| "jev-latest".into());
    let data_dir = PathBuf::from(std::env::var("DATA_DIR").unwrap_or_else(|_| "./data".into()));
    let samples_dir =
        PathBuf::from(std::env::var("SAMPLES_DIR").unwrap_or_else(|_| "./samples".into()));
    let bind = std::env::var("BIND").unwrap_or_else(|_| "0.0.0.0:3000".into());

    tokio::fs::create_dir_all(&data_dir)
        .await
        .expect("create data dir");

    let db = connect_with_retry(&database_url).await;
    sqlx::migrate!("./migrations")
        .run(&db)
        .await
        .expect("run migrations");
    let state = AppState {
        db: db.clone(),
        jev: jev_key.map(|key| JevClient::new(key, jev_model)),
        data_dir,
        samples_dir,
    };
    if let Err(err) = seed_if_empty(&state).await {
        tracing::error!(error = %err, "seed failed");
        std::process::exit(1);
    }

    let app = Router::new()
        .route("/api/health", get(health))
        .route("/api/taxonomy", get(taxonomy))
        .route("/api/clients", get(list_clients))
        .route("/api/rules", get(list_rules).post(create_rule))
        .route("/api/rules/:id", axum::routing::delete(delete_rule))
        .route(
            "/api/clients/:id/documents",
            get(list_documents).post(upload),
        )
        .route("/api/clients/:id/pile", get(pile_info))
        .route("/api/clients/:id/sort-pile", post(sort_pile))
        .route("/api/clients/:id/apply-rules", post(apply_rules))
        .route(
            "/api/documents/:id",
            axum::routing::patch(move_document).delete(delete_document),
        )
        .route("/api/documents/:id/file", get(download))
        .layer(DefaultBodyLimit::max(40 * 1024 * 1024))
        .layer(CorsLayer::permissive())
        .layer(TraceLayer::new_for_http())
        .with_state(state);

    let listener = tokio::net::TcpListener::bind(&bind)
        .await
        .expect("bind");
    tracing::info!(%bind, "vault api listening");
    axum::serve(listener, app).await.expect("serve");
}

async fn connect_with_retry(url: &str) -> PgPool {
    for attempt in 1..=30 {
        match PgPoolOptions::new()
            .max_connections(8)
            .acquire_timeout(Duration::from_secs(5))
            .connect(url)
            .await
        {
            Ok(pool) => return pool,
            Err(err) => {
                tracing::warn!(attempt, error = %err, "waiting for postgres");
                tokio::time::sleep(Duration::from_secs(1)).await;
            }
        }
    }
    panic!("postgres did not become reachable");
}

async fn health(State(state): State<AppState>) -> Result<Json<Value>, AppError> {
    sqlx::query("SELECT 1").execute(&state.db).await?;
    Ok(Json(json!({
        "ok": true,
        "database": "up",
        "jevConfigured": state.jev.is_some(),
        "service": "vault",
    })))
}

async fn taxonomy() -> Json<Value> {
    Json(json!({
        "reviewThreshold": taxonomy::REVIEW_CONFIDENCE,
        "folders": FOLDERS.iter().map(|f| json!({
            "slug": f.slug,
            "name": f.name,
            "criteria": f.criteria,
        })).collect::<Vec<_>>(),
    }))
}

async fn list_clients(State(state): State<AppState>) -> Result<Json<Vec<ClientDto>>, AppError> {
    let rows = sqlx::query_as::<_, ClientRow>(
        "SELECT id, code, name, preparer, tax_year FROM clients ORDER BY name",
    )
    .fetch_all(&state.db)
    .await?;
    Ok(Json(rows.into_iter().map(client_dto).collect()))
}

async fn list_rules(State(state): State<AppState>) -> Result<Json<Vec<RuleDto>>, AppError> {
    let rows = fetch_rule_rows(&state.db).await?;
    Ok(Json(rows.into_iter().map(rule_dto).collect()))
}

async fn create_rule(
    State(state): State<AppState>,
    Json(body): Json<NewRuleBody>,
) -> Result<(StatusCode, Json<RuleDto>), AppError> {
    let name = body.name.trim();
    if name.is_empty() || name.len() > 80 {
        return Err(AppError::BadRequest(
            "Name the rule in 80 characters or fewer".into(),
        ));
    }
    let field = RuleField::parse(&body.field)
        .ok_or_else(|| AppError::BadRequest("Field must be vendor, filename, or text".into()))?;
    let op = RuleOp::parse(&body.operator)
        .ok_or_else(|| AppError::BadRequest("Operator must be contains or matches".into()))?;
    rules::validate_pattern(op, &body.pattern).map_err(AppError::BadRequest)?;
    if !taxonomy::is_folder(&body.folder_slug) {
        return Err(AppError::BadRequest("Unknown folder".into()));
    }
    if let Some(client_id) = body.client_id {
        ensure_client(&state.db, client_id).await?;
    }
    let priority = body.priority.unwrap_or(100).clamp(0, 1000);
    let row = sqlx::query_as::<_, RuleRow>(
        r#"
        INSERT INTO rules (name, client_id, field, operator, pattern, folder_slug, priority, saved_search)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING id, client_id, name, field, operator, pattern, folder_slug, priority, saved_search
        "#,
    )
    .bind(name)
    .bind(body.client_id)
    .bind(field.as_str())
    .bind(op.as_str())
    .bind(body.pattern.trim())
    .bind(&body.folder_slug)
    .bind(priority)
    .bind(body.saved_search.unwrap_or(false))
    .fetch_one(&state.db)
    .await?;
    Ok((StatusCode::CREATED, Json(rule_dto(row))))
}

async fn delete_rule(State(state): State<AppState>, Path(id): Path<Uuid>) -> Result<StatusCode, AppError> {
    let result = sqlx::query("DELETE FROM rules WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }
    Ok(StatusCode::NO_CONTENT)
}

async fn list_documents(
    State(state): State<AppState>,
    Path(client_id): Path<Uuid>,
    Query(query): Query<DocQuery>,
) -> Result<Json<Value>, AppError> {
    ensure_client(&state.db, client_id).await?;
    let folder = blank_to_none(query.folder);
    if let Some(slug) = &folder {
        if !taxonomy::is_folder(slug) {
            return Err(AppError::BadRequest("Unknown folder".into()));
        }
    }
    let like = query.q.as_deref().map(str::trim).filter(|q| !q.is_empty()).map(like_pattern);
    let rows = sqlx::query_as::<_, DocumentRow>(
        r#"
        SELECT * FROM documents
        WHERE client_id = $1
          AND ($2::text IS NULL OR folder_slug = $2)
          AND ($3::bool IS NULL OR needs_review = $3)
          AND (
            $4::text IS NULL
            OR filename ILIKE $4 ESCAPE '\'
            OR text_content ILIKE $4 ESCAPE '\'
            OR COALESCE(vendor, '') ILIKE $4 ESCAPE '\'
          )
        ORDER BY created_at DESC
        LIMIT 500
        "#,
    )
    .bind(client_id)
    .bind(&folder)
    .bind(query.review)
    .bind(&like)
    .fetch_all(&state.db)
    .await?;

    let rows = if let Some(rule_id) = query.rule {
        let rules = load_rules(&state.db).await?;
        let rule = rules
            .iter()
            .find(|r| r.id == rule_id)
            .ok_or(AppError::NotFound)?;
        rows.into_iter()
            .filter(|row| {
                let doc = doc_from_row(row);
                rules::rule_matches(rule, &doc)
            })
            .collect::<Vec<_>>()
    } else {
        rows
    };

    let counts = folder_counts(&state.db, client_id).await?;
    Ok(Json(json!({
        "documents": rows.iter().map(document_dto).collect::<Vec<_>>(),
        "counts": counts,
    })))
}

async fn upload(
    State(state): State<AppState>,
    Path(client_id): Path<Uuid>,
    mut multipart: Multipart,
) -> Result<Json<Vec<DocumentDto>>, AppError> {
    ensure_client(&state.db, client_id).await?;
    let rules = load_rules(&state.db).await?;
    let mut stored = Vec::new();
    let mut count = 0usize;
    while let Some(field) = multipart
        .next_field()
        .await
        .map_err(|err| AppError::BadRequest(err.to_string()))?
    {
        let Some(raw_name) = field.file_name().map(|s| s.to_string()) else {
            continue;
        };
        let filename = clean_filename(&raw_name);
        let bytes = field
            .bytes()
            .await
            .map_err(|err| AppError::BadRequest(err.to_string()))?;
        if bytes.is_empty() {
            return Err(AppError::BadRequest(format!("{filename} is empty")));
        }
        if bytes.len() > MAX_FILE_BYTES {
            return Err(AppError::BadRequest(format!(
                "{filename} is larger than 12 MB"
            )));
        }
        count += 1;
        if count > MAX_FILES {
            return Err(AppError::BadRequest(
                "Upload at most 25 files at a time".into(),
            ));
        }
        let dto = store_classified(&state, client_id, &filename, &bytes, "upload", &rules, true).await?;
        stored.push(dto);
    }
    if stored.is_empty() {
        return Err(AppError::BadRequest(
            "Choose one or more files to upload".into(),
        ));
    }
    Ok(Json(stored))
}

async fn pile_info(
    State(state): State<AppState>,
    Path(client_id): Path<Uuid>,
) -> Result<Json<Value>, AppError> {
    let client = ensure_client(&state.db, client_id).await?;
    let dir = state.samples_dir.join("inbox");
    let mut files = Vec::new();
    if client.code == "paypers" {
        if let Ok(mut rd) = tokio::fs::read_dir(&dir).await {
            while let Ok(Some(entry)) = rd.next_entry().await {
                let name = entry.file_name().to_string_lossy().to_string();
                if name.starts_with('.') || !entry.file_type().await.map(|t| t.is_file()).unwrap_or(false) {
                    continue;
                }
                let len = entry.metadata().await.map(|m| m.len()).unwrap_or(0);
                files.push(json!({ "name": name, "bytes": len }));
            }
        }
        files.sort_by(|a, b| a["name"].as_str().cmp(&b["name"].as_str()));
    }
    let sorted = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM documents WHERE client_id = $1 AND origin = 'demo-pile'",
    )
    .bind(client_id)
    .fetch_one(&state.db)
    .await?;
    Ok(Json(json!({
        "files": files,
        "sortedCount": sorted,
    })))
}

async fn sort_pile(
    State(state): State<AppState>,
    Path(client_id): Path<Uuid>,
) -> Result<Response, AppError> {
    ensure_client(&state.db, client_id).await?;
    let (tx, rx) = tokio::sync::mpsc::channel::<Event>(16);
    tokio::spawn(async move {
        if let Err(err) = run_pile(&state, client_id, &tx).await {
            let message = match err {
                AppError::BadRequest(message) => message,
                _ => "The pile could not be sorted".into(),
            };
            let _ = tx
                .send(Event::default().event("error").data(message))
                .await;
        }
    });
    let stream = ReceiverStream::new(rx).map(Ok::<_, std::convert::Infallible>);
    let mut response = Sse::new(stream)
        .keep_alive(KeepAlive::new().interval(Duration::from_secs(15)))
        .into_response();
    response.headers_mut().insert(
        header::HeaderName::from_static("x-accel-buffering"),
        header::HeaderValue::from_static("no"),
    );
    response.headers_mut().insert(
        header::CACHE_CONTROL,
        header::HeaderValue::from_static("no-cache"),
    );
    Ok(response)
}

async fn run_pile(
    state: &AppState,
    client_id: Uuid,
    tx: &tokio::sync::mpsc::Sender<Event>,
) -> Result<(), AppError> {
    let client = ensure_client(&state.db, client_id).await?;
    if client.code != "paypers" {
        return Err(AppError::BadRequest(
            "The sample year-end pile belongs to Paypers Studio".into(),
        ));
    }
    let old = sqlx::query_as::<_, (Uuid, String)>(
        "SELECT id, storage_path FROM documents WHERE client_id = $1 AND origin = 'demo-pile'",
    )
    .bind(client_id)
    .fetch_all(&state.db)
    .await?;
    for (_, path) in &old {
        let _ = tokio::fs::remove_file(path).await;
    }
    sqlx::query("DELETE FROM documents WHERE client_id = $1 AND origin = 'demo-pile'")
        .bind(client_id)
        .execute(&state.db)
        .await?;

    let dir = state.samples_dir.join("inbox");
    let mut names = Vec::new();
    let mut rd = tokio::fs::read_dir(&dir).await.map_err(|_| {
        AppError::BadRequest("The sample pile is not in the image".into())
    })?;
    while let Some(entry) = rd.next_entry().await? {
        if entry.file_type().await?.is_file() {
            let name = entry.file_name().to_string_lossy().to_string();
            if !name.starts_with('.') {
                names.push(name);
            }
        }
    }
    names.sort();
    if names.is_empty() {
        return Err(AppError::BadRequest("The sample pile is empty".into()));
    }
    let _ = tx
        .send(
            Event::default()
                .event("start")
                .data(json!({ "total": names.len() }).to_string()),
        )
        .await;

    let rules = load_rules(&state.db).await?;
    let mut filed = 0usize;
    for name in &names {
        let bytes = tokio::fs::read(dir.join(name)).await?;
        let dto = store_classified(state, client_id, name, &bytes, "demo-pile", &rules, true).await?;
        filed += 1;
        let _ = tx
            .send(
                Event::default()
                    .event("filed")
                    .data(serde_json::to_string(&dto).unwrap_or_else(|_| "{}".into())),
            )
            .await;
    }
    let _ = tx
        .send(
            Event::default()
                .event("done")
                .data(json!({ "count": filed, "jevConfigured": state.jev.is_some() }).to_string()),
        )
        .await;
    Ok(())
}

async fn apply_rules(
    State(state): State<AppState>,
    Path(client_id): Path<Uuid>,
) -> Result<Json<Value>, AppError> {
    ensure_client(&state.db, client_id).await?;
    let rules = load_rules(&state.db).await?;
    let rows = sqlx::query_as::<_, DocumentRow>(
        "SELECT * FROM documents WHERE client_id = $1 AND classifier <> 'manual' ORDER BY created_at",
    )
    .bind(client_id)
    .fetch_all(&state.db)
    .await?;
    let mut updated = Vec::new();
    for row in rows {
        let doc = doc_from_row(&row);
        let Some(rule) = rules::first_match(&rules, client_id, &doc) else {
            continue;
        };
        if row.folder_slug == rule.folder_slug && row.classifier == "rule" && row.rule_id == Some(rule.id) {
            continue;
        }
        let decision = decide::decide(&doc, client_id, &rules, None, None);
        let saved = update_decision(&state.db, row.id, &decision).await?;
        updated.push(document_dto(&saved));
    }
    Ok(Json(json!({
        "updated": updated.len(),
        "documents": updated,
    })))
}

async fn move_document(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(body): Json<MoveBody>,
) -> Result<Json<DocumentDto>, AppError> {
    if !taxonomy::is_folder(&body.folder_slug) {
        return Err(AppError::BadRequest("Unknown folder".into()));
    }
    let row = sqlx::query_as::<_, DocumentRow>(
        r#"
        UPDATE documents
        SET folder_slug = $1,
            classifier = 'manual',
            confidence = 1,
            needs_review = false,
            rule_id = NULL,
            rule_name = NULL,
            detail = 'Moved by a preparer',
            model = NULL,
            belongs_noul = NULL
        WHERE id = $2
        RETURNING *
        "#,
    )
    .bind(&body.folder_slug)
    .bind(id)
    .fetch_optional(&state.db)
    .await?
    .ok_or(AppError::NotFound)?;
    Ok(Json(document_dto(&row)))
}

async fn delete_document(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, AppError> {
    let path = sqlx::query_scalar::<_, String>("DELETE FROM documents WHERE id = $1 RETURNING storage_path")
        .bind(id)
        .fetch_optional(&state.db)
        .await?
        .ok_or(AppError::NotFound)?;
    let _ = tokio::fs::remove_file(path).await;
    Ok(StatusCode::NO_CONTENT)
}

async fn download(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Response, AppError> {
    let row = sqlx::query_as::<_, (String, String)>(
        "SELECT storage_path, mime FROM documents WHERE id = $1",
    )
    .bind(id)
    .fetch_optional(&state.db)
    .await?
    .ok_or(AppError::NotFound)?;
    let bytes = tokio::fs::read(&row.0).await.map_err(|_| AppError::NotFound)?;
    Ok((
        [
            (header::CONTENT_TYPE, row.1),
            (
                header::CONTENT_DISPOSITION,
                "inline".into(),
            ),
        ],
        bytes,
    )
        .into_response())
}

async fn store_classified(
    state: &AppState,
    client_id: Uuid,
    filename: &str,
    bytes: &[u8],
    origin: &str,
    rules: &[Rule],
    allow_jev: bool,
) -> Result<DocumentDto, AppError> {
    let text = ingest::text_from_bytes(filename, bytes);
    let doc = extract::analyze(filename, &text);
    let ruled = rules::first_match(rules, client_id, &doc).is_some();
    let (ai, note) = if allow_jev && !ruled {
        ask_jev(state, filename, bytes, &doc).await
    } else {
        (None, None)
    };
    let decision = decide::decide(&doc, client_id, rules, ai.as_ref(), note.as_deref());
    tracing::info!(
        %filename,
        folder = %decision.folder,
        source = decision.source.as_str(),
        confidence = decision.confidence,
        "classified"
    );
    let id = Uuid::new_v4();
    let path = state.data_dir.join(id.to_string());
    let mut file = tokio::fs::File::create(&path).await?;
    file.write_all(bytes).await?;
    file.flush().await?;
    let mime = ingest::mime_for(filename, bytes);
    let row = insert_document(
        &state.db,
        id,
        client_id,
        filename,
        &mime,
        bytes.len() as i64,
        &path,
        &text,
        origin,
        &decision,
    )
    .await?;
    Ok(document_dto(&row))
}

async fn ask_jev(
    state: &AppState,
    filename: &str,
    bytes: &[u8],
    doc: &DocText,
) -> (Option<vault_api::decide::AiAnswer>, Option<String>) {
    let Some(jev) = &state.jev else {
        return (None, Some("Jev is not configured.".into()));
    };
    let image = if is_image(filename, bytes) {
        Some(bytes)
    } else {
        None
    };
    match jev.classify(doc, image).await {
        Ok(answer) => (Some(answer), None),
        Err(err) => {
            tracing::warn!(%filename, error = %err, "jev unavailable, using keywords");
            (None, Some(err.to_string()))
        }
    }
}

async fn insert_document(
    db: &PgPool,
    id: Uuid,
    client_id: Uuid,
    filename: &str,
    mime: &str,
    byte_size: i64,
    path: &FsPath,
    text: &str,
    origin: &str,
    decision: &Decision,
) -> Result<DocumentRow, AppError> {
    let row = sqlx::query_as::<_, DocumentRow>(
        r#"
        INSERT INTO documents (
            id, client_id, folder_slug, filename, mime, byte_size, storage_path, text_content,
            vendor, amount_cents, doc_date, confidence, classifier, rule_id, rule_name, detail,
            needs_review, belongs_noul, model, probabilities, origin
        )
        VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8,
            $9, $10, $11, $12, $13, $14, $15, $16,
            $17, $18, $19, $20, $21
        )
        RETURNING *
        "#,
    )
    .bind(id)
    .bind(client_id)
    .bind(&decision.folder)
    .bind(filename)
    .bind(mime)
    .bind(byte_size)
    .bind(path.to_string_lossy().as_ref())
    .bind(text)
    .bind(&decision.vendor)
    .bind(decision.amount_cents)
    .bind(decision.doc_date)
    .bind(decision.confidence)
    .bind(decision.source.as_str())
    .bind(decision.rule_id)
    .bind(&decision.rule_name)
    .bind(&decision.detail)
    .bind(decision.needs_review)
    .bind(decision.belongs_noul)
    .bind(&decision.model)
    .bind(&decision.probabilities)
    .bind(origin)
    .fetch_one(db)
    .await?;
    Ok(row)
}

async fn update_decision(db: &PgPool, id: Uuid, decision: &Decision) -> Result<DocumentRow, AppError> {
    let row = sqlx::query_as::<_, DocumentRow>(
        r#"
        UPDATE documents
        SET folder_slug = $2,
            confidence = $3,
            classifier = $4,
            rule_id = $5,
            rule_name = $6,
            detail = $7,
            needs_review = $8,
            vendor = COALESCE($9, vendor),
            amount_cents = COALESCE($10, amount_cents),
            doc_date = COALESCE($11, doc_date)
        WHERE id = $1
        RETURNING *
        "#,
    )
    .bind(id)
    .bind(&decision.folder)
    .bind(decision.confidence)
    .bind(decision.source.as_str())
    .bind(decision.rule_id)
    .bind(&decision.rule_name)
    .bind(&decision.detail)
    .bind(decision.needs_review)
    .bind(&decision.vendor)
    .bind(decision.amount_cents)
    .bind(decision.doc_date)
    .fetch_one(db)
    .await?;
    Ok(row)
}

async fn seed_if_empty(state: &AppState) -> Result<(), AppError> {
    let count = sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM clients")
        .fetch_one(&state.db)
        .await?;
    if count > 0 {
        tracing::info!("clients already present, skipping seed");
        return Ok(());
    }
    let manifest_path = state.samples_dir.join("manifest.json");
    let raw = tokio::fs::read_to_string(&manifest_path).await.map_err(|_| {
        AppError::BadRequest(format!(
            "Sample manifest missing at {}",
            manifest_path.display()
        ))
    })?;
    let manifest: Manifest = serde_json::from_str(&raw)
        .map_err(|err| AppError::BadRequest(format!("Sample manifest is invalid ({err})")))?;

    let mut ids = std::collections::HashMap::new();
    for client in &manifest.clients {
        let id = sqlx::query_scalar::<_, Uuid>(
            "INSERT INTO clients (code, name, preparer, tax_year) VALUES ($1, $2, $3, $4) RETURNING id",
        )
        .bind(&client.code)
        .bind(&client.name)
        .bind(&client.preparer)
        .bind(client.tax_year)
        .fetch_one(&state.db)
        .await?;
        ids.insert(client.code.clone(), id);
    }
    for rule in &manifest.rules {
        let client_id = match &rule.client {
            Some(code) => Some(
                *ids.get(code)
                    .ok_or_else(|| AppError::BadRequest(format!("Unknown client {code}")))?,
            ),
            None => None,
        };
        let field = RuleField::parse(&rule.field)
            .ok_or_else(|| AppError::BadRequest(format!("Bad rule field in {}", rule.name)))?;
        let op = RuleOp::parse(&rule.operator)
            .ok_or_else(|| AppError::BadRequest(format!("Bad rule operator in {}", rule.name)))?;
        rules::validate_pattern(op, &rule.pattern).map_err(AppError::BadRequest)?;
        sqlx::query(
            r#"
            INSERT INTO rules (name, client_id, field, operator, pattern, folder_slug, priority, saved_search)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            "#,
        )
        .bind(&rule.name)
        .bind(client_id)
        .bind(field.as_str())
        .bind(op.as_str())
        .bind(&rule.pattern)
        .bind(&rule.folder)
        .bind(rule.priority)
        .bind(rule.saved_search)
        .execute(&state.db)
        .await?;
    }
    let loaded = load_rules(&state.db).await?;
    for file in &manifest.library {
        let client_id = *ids
            .get(&file.client)
            .ok_or_else(|| AppError::BadRequest(format!("Unknown client {}", file.client)))?;
        let path = state.samples_dir.join(&file.file);
        let bytes = tokio::fs::read(&path).await.map_err(|_| {
            AppError::BadRequest(format!("Missing sample {}", path.display()))
        })?;
        let filename = clean_filename(&file.file);
        // Seed is deterministic and does not call Jev, so startup does not
        // depend on the network. The year-end pile button is the live call.
        store_classified(state, client_id, &filename, &bytes, "seed", &loaded, false).await?;
    }
    tracing::info!(clients = ids.len(), "seeded demo firm");
    Ok(())
}

async fn ensure_client(db: &PgPool, id: Uuid) -> Result<ClientRow, AppError> {
    sqlx::query_as::<_, ClientRow>(
        "SELECT id, code, name, preparer, tax_year FROM clients WHERE id = $1",
    )
    .bind(id)
    .fetch_optional(db)
    .await?
    .ok_or(AppError::NotFound)
}

async fn fetch_rule_rows(db: &PgPool) -> Result<Vec<RuleRow>, AppError> {
    Ok(sqlx::query_as::<_, RuleRow>(
        r#"
        SELECT id, client_id, name, field, operator, pattern, folder_slug, priority, saved_search
        FROM rules
        ORDER BY priority DESC, name
        "#,
    )
    .fetch_all(db)
    .await?)
}

async fn load_rules(db: &PgPool) -> Result<Vec<Rule>, AppError> {
    let rows = fetch_rule_rows(db).await?;
    Ok(rows.into_iter().filter_map(rule_from_row).collect())
}

fn rule_from_row(row: RuleRow) -> Option<Rule> {
    Some(Rule {
        id: row.id,
        client_id: row.client_id,
        name: row.name,
        field: RuleField::parse(&row.field)?,
        op: RuleOp::parse(&row.operator)?,
        pattern: row.pattern,
        folder_slug: row.folder_slug,
        priority: row.priority,
        saved_search: row.saved_search,
    })
}

async fn folder_counts(db: &PgPool, client_id: Uuid) -> Result<Value, AppError> {
    let rows = sqlx::query("SELECT folder_slug, COUNT(*)::bigint AS n FROM documents WHERE client_id = $1 GROUP BY folder_slug")
        .bind(client_id)
        .fetch_all(db)
        .await?;
    let mut counts = serde_json::Map::new();
    for folder in FOLDERS {
        counts.insert(folder.slug.into(), json!(0));
    }
    for row in rows {
        let slug: String = row.try_get("folder_slug")?;
        let n: i64 = row.try_get("n")?;
        counts.insert(slug, json!(n));
    }
    Ok(Value::Object(counts))
}

fn doc_from_row(row: &DocumentRow) -> DocText {
    extract::from_stored(&row.filename, &row.text_content, row.vendor.as_deref())
}

fn document_dto(row: &DocumentRow) -> DocumentDto {
    DocumentDto {
        id: row.id,
        client_id: row.client_id,
        folder_slug: row.folder_slug.clone(),
        filename: row.filename.clone(),
        mime: row.mime.clone(),
        byte_size: row.byte_size,
        vendor: row.vendor.clone(),
        amount_cents: row.amount_cents,
        doc_date: row.doc_date,
        confidence: row.confidence,
        classifier: row.classifier.clone(),
        rule_id: row.rule_id,
        rule_name: row.rule_name.clone(),
        detail: row.detail.clone().unwrap_or_default(),
        needs_review: row.needs_review,
        belongs_noul: row.belongs_noul,
        model: row.model.clone(),
        probabilities: row.probabilities.clone(),
        origin: row.origin.clone(),
        excerpt: excerpt(&row.text_content),
        created_at: row.created_at,
    }
}

fn client_dto(row: ClientRow) -> ClientDto {
    ClientDto {
        id: row.id,
        code: row.code,
        name: row.name,
        preparer: row.preparer,
        tax_year: row.tax_year,
    }
}

fn rule_dto(row: RuleRow) -> RuleDto {
    RuleDto {
        id: row.id,
        client_id: row.client_id,
        name: row.name,
        field: row.field,
        operator: row.operator,
        pattern: row.pattern,
        folder_slug: row.folder_slug,
        priority: row.priority,
        saved_search: row.saved_search,
    }
}

fn excerpt(text: &str) -> String {
    let collapsed = text.split_whitespace().collect::<Vec<_>>().join(" ");
    collapsed.chars().take(500).collect()
}

fn like_pattern(q: &str) -> String {
    let escaped = q.replace('\\', "\\\\").replace('%', "\\%").replace('_', "\\_");
    format!("%{escaped}%")
}

fn blank_to_none(value: Option<String>) -> Option<String> {
    value.map(|v| v.trim().to_string()).filter(|v| !v.is_empty())
}

fn clean_filename(raw: &str) -> String {
    let base = FsPath::new(raw)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("upload");
    let cleaned: String = base
        .chars()
        .filter(|c| *c != '"' && *c != '\n' && *c != '\r' && *c != '/')
        .take(180)
        .collect();
    if cleaned.is_empty() {
        "upload".into()
    } else {
        cleaned
    }
}
