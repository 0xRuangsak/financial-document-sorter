//! Clerkbox HTTP server. Classification rules live in the library crate and are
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
use clerkbox_api::decide::{self, Decision};
use clerkbox_api::extract::{self, DocText};
use clerkbox_api::ingest::{self, is_image};
use clerkbox_api::jev::JevClient;
use clerkbox_api::rules::{self, Rule, RuleField, RuleOp};
use clerkbox_api::records::{self, Record};
use clerkbox_api::taxonomy::{self, FOLDERS};

mod auth;
mod vault;

const MAX_FILE_BYTES: usize = 12 * 1024 * 1024;
const MAX_FILES: usize = 25;

#[derive(Clone)]
struct AppState {
    db: PgPool,
    jev: Option<JevClient>,
    data_dir: PathBuf,
    samples_dir: PathBuf,
    /// The fictional sample piles, one per client that has one.
    piles: Vec<PileConfig>,
    /// Per-address limits on sign-in, share links and sign-ups.
    limits: std::sync::Arc<auth::Limits>,
    /// Mark the session cookie Secure (when the public origin is https).
    cookie_secure: bool,
}

/// Which client gets a sample pile in its inbox, and where the files are.
#[derive(Clone, Debug, Deserialize)]
struct PileConfig {
    client: String,
    dir: String,
}

impl Default for PileConfig {
    fn default() -> Self {
        Self {
            client: "ortiz".into(),
            dir: "inbox".into(),
        }
    }
}

#[derive(Debug, thiserror::Error)]
pub(crate) enum AppError {
    #[error("not found")]
    NotFound,
    #[error("{0}")]
    BadRequest(String),
    /// No live firm session, or no share token where one is required.
    #[error("unauthorized")]
    Unauthorized,
    #[error("wrong email or password")]
    WrongLogin,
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
            AppError::Unauthorized => (StatusCode::UNAUTHORIZED, "Sign in to Clerkbox first".to_string()),
            AppError::WrongLogin => (StatusCode::UNAUTHORIZED, "That email and password don't match".to_string()),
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
    code: String,
    name: String,
}

#[derive(Debug, sqlx::FromRow)]
struct ClientSummaryRow {
    id: Uuid,
    code: String,
    name: String,
    preparer: String,
    tax_year: i32,
    country: String,
    inbox_count: i64,
    filed_count: i64,
    review_count: i64,
    last_worked: Option<DateTime<Utc>>,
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
    sorted_at: Option<DateTime<Utc>>,
    previous: Option<Value>,
    currency: Option<String>,
    display_name: Option<String>,
    ready_for_client: bool,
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
    country: String,
    inbox_count: i64,
    filed_count: i64,
    review_count: i64,
    /// The sample pile can be put back in this client's inbox.
    has_sample_pile: bool,
    /// When a file of this client was last sorted or changed, so a new
    /// device can open the client the preparer was working on.
    last_worked: Option<DateTime<Utc>>,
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
    /// USD, GBP, CAD or AUD: a marker in the text, else the client's currency.
    currency: String,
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
    sorted_at: Option<DateTime<Utc>>,
    /// What Clerkbox decided before a preparer moved it, if they did.
    previous: Option<Value>,
    /// The name the firm chose to keep, if any. `record.suggestedName` is
    /// Clerkbox's suggestion.
    display_name: Option<String>,
    /// Shown to the client as "Ready for you" on a share.
    ready_for_client: bool,
    /// The document as a structured record: type, period, payer, account.
    record: Record,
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
    /// Only files a preparer moved or checked by hand, newest first.
    changed: Option<bool>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct MoveBody {
    folder_slug: String,
}

/// A document's earlier filing, sent back by Undo.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RestoreBody {
    folder_slug: String,
    classifier: String,
    confidence: f32,
    needs_review: bool,
    rule_id: Option<Uuid>,
    rule_name: Option<String>,
    detail: Option<String>,
    model: Option<String>,
    belongs_noul: Option<f32>,
    probabilities: Option<Value>,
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
    #[serde(default)]
    pile: Option<PileConfig>,
    /// More than one client can have a pile; `pile` is the older single form.
    #[serde(default)]
    piles: Vec<PileConfig>,
    /// Files the firm prepared for a client (an engagement letter), filed in
    /// Other and marked ready for the client's share.
    #[serde(default)]
    prepared: Vec<ManifestFile>,
}

impl Manifest {
    fn all_piles(&self) -> Vec<PileConfig> {
        if !self.piles.is_empty() {
            return self.piles.clone();
        }
        vec![self.pile.clone().unwrap_or_default()]
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ManifestClient {
    code: String,
    name: String,
    preparer: String,
    tax_year: i32,
    #[serde(default = "default_country")]
    country: String,
    /// What the firm asks this client for: the client's request list.
    #[serde(default)]
    checklist: Vec<ManifestChecklistItem>,
}

#[derive(Deserialize)]
struct ManifestChecklistItem {
    label: String,
    #[serde(rename = "type")]
    doc_type: String,
}

fn default_country() -> String {
    "US".into()
}

/// The currency a client's documents are in when their text only says "$".
fn home_currency(country: &str) -> &'static str {
    match country {
        "UK" => "GBP",
        "CA" => "CAD",
        "AU" => "AUD",
        _ => "USD",
    }
}

fn currency_for(text: &str, country: &str) -> &'static str {
    extract::currency_of(text).unwrap_or_else(|| home_currency(country))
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
                .unwrap_or_else(|_| "clerkbox_api=info,tower_http=info".into()),
        )
        .init();

    let database_url = std::env::var("DATABASE_URL").unwrap_or_else(|_| {
        "postgres://clerkbox:clerkbox@127.0.0.1:5432/clerkbox?sslmode=disable".into()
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
    let public_origin = public_origin();

    tokio::fs::create_dir_all(&data_dir)
        .await
        .expect("create data dir");

    let db = connect_with_retry(&database_url).await;
    sqlx::migrate!("./migrations")
        .run(&db)
        .await
        .expect("run migrations");
    let piles = match read_manifest(&samples_dir).await {
        Ok(manifest) => manifest.all_piles(),
        Err(err) => {
            tracing::warn!(error = %err, "no sample manifest; the inbox starts empty");
            Vec::new()
        }
    };
    let state = AppState {
        db: db.clone(),
        jev: jev_key.map(|key| JevClient::new(key, jev_model)),
        data_dir,
        samples_dir,
        piles,
        limits: std::sync::Arc::new(auth::Limits::default()),
        cookie_secure: public_origin.starts_with("https://"),
    };
    if let Err(err) = auth::seed_owner(&db).await {
        tracing::error!(error = %err, "could not create the owner account");
        std::process::exit(1);
    }
    if let Err(err) = seed_if_empty(&state).await {
        tracing::error!(error = %err, "seed failed");
        std::process::exit(1);
    }
    if let Err(err) = recover_and_bootstrap(&state).await {
        tracing::error!(error = %err, "could not prepare the inbox");
        std::process::exit(1);
    }

    let app = app(state, &public_origin);

    let listener = tokio::net::TcpListener::bind(&bind)
        .await
        .expect("bind");
    tracing::info!(%bind, "clerkbox api listening");
    axum::serve(listener, app.into_make_service_with_connect_info::<std::net::SocketAddr>())
        .await
        .expect("serve");
}

/// The one browser origin allowed to call the API across origins: the app
/// itself. `CLERKBOX_PUBLIC_ORIGIN`, else http://localhost:<CLERKBOX_PORT or 8080>.
fn public_origin() -> String {
    std::env::var("CLERKBOX_PUBLIC_ORIGIN")
        .ok()
        .map(|s| s.trim().trim_end_matches('/').to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            let port = std::env::var("CLERKBOX_PORT").unwrap_or_else(|_| "8080".into());
            format!("http://localhost:{port}")
        })
}

/// Every route, with its guard. Firm routes need a session; the client
/// share routes take their token from a header; sign-in, the landing page's
/// sign-up and the share routes are rate-limited.
fn app(state: AppState, public_origin: &str) -> Router {
    use axum::http::{header as h, HeaderName, HeaderValue, Method};
    use axum::middleware::from_fn_with_state;
    use tower_http::trace::DefaultMakeSpan;

    let firm = Router::new()
        .route("/api/auth/me", get(auth::me))
        .route("/api/taxonomy", get(taxonomy))
        .route("/api/clients", get(list_clients))
        .route("/api/rules/preview", post(preview_rule))
        .route("/api/rules", get(list_rules).post(create_rule))
        .route("/api/rules/:id", axum::routing::delete(delete_rule).put(update_rule))
        .route("/api/search", get(search_firm))
        .route("/api/clients/:id/documents", get(list_documents).post(upload))
        .route("/api/clients/:id/sort", post(sort_inbox))
        .route("/api/clients/:id/sample-pile", post(restore_sample_pile))
        .route("/api/clients/:id/apply-rules", post(apply_rules))
        .route("/api/documents/:id", axum::routing::patch(move_document).delete(delete_document))
        .route("/api/documents/:id/file", get(download))
        .route("/api/documents/:id/text", get(document_text))
        .route("/api/documents/:id/decision", axum::routing::put(restore_decision))
        .route("/api/documents/:id/name", axum::routing::patch(vault::rename_document))
        .route("/api/documents/:id/ready", axum::routing::patch(vault::set_ready))
        .route("/api/clients/:id/checklist", get(vault::client_checklist))
        .route("/api/clients/:id/shares", get(vault::list_shares).post(vault::create_share))
        .route("/api/shares/:id", axum::routing::delete(vault::revoke_share))
        .route_layer(from_fn_with_state(state.clone(), auth::require_firm));

    // The token travels in X-Share-Token, never in the path.
    let share = Router::new()
        .route("/api/share", get(vault::share_view))
        .route("/api/share/files/:id", get(vault::share_download))
        .route("/api/share/upload", post(vault::share_upload))
        .route_layer(from_fn_with_state(state.clone(), auth::limit_share));

    let login = Router::new()
        .route("/api/auth/login", post(auth::login))
        .route_layer(from_fn_with_state(state.clone(), auth::limit_login));

    let signup = Router::new()
        .route("/api/signups", post(sign_up))
        .route_layer(from_fn_with_state(state.clone(), auth::limit_signup));

    let cors = match HeaderValue::from_str(public_origin) {
        Ok(origin) => CorsLayer::new()
            .allow_origin(tower_http::cors::AllowOrigin::list([origin]))
            .allow_credentials(true)
            .allow_methods([Method::GET, Method::POST, Method::PUT, Method::PATCH, Method::DELETE])
            .allow_headers([h::CONTENT_TYPE, HeaderName::from_static(clerkbox_api::security::SHARE_TOKEN_HEADER)]),
        Err(_) => {
            tracing::warn!(%public_origin, "CLERKBOX_PUBLIC_ORIGIN is not a valid origin; cross-origin calls are refused");
            CorsLayer::new()
        }
    };

    Router::new()
        .route("/api/health", get(health))
        .route("/api/auth/logout", post(auth::logout))
        .merge(firm)
        .merge(share)
        .merge(login)
        .merge(signup)
        .layer(DefaultBodyLimit::max(40 * 1024 * 1024))
        .layer(cors)
        // Request spans name the method and path only: never headers, so a
        // share token or session cookie is never written to the log.
        .layer(TraceLayer::new_for_http().make_span_with(DefaultMakeSpan::new().include_headers(false)))
        .with_state(state)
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

#[derive(Deserialize)]
struct SignUpBody {
    email: String,
    source: Option<String>,
    /// The plan picked on the landing page: season-pass, solo, practice or firm.
    plan: Option<String>,
}

/// An email left on the landing page. Saying the same address twice is not
/// an error; the answer says it was already there.
async fn sign_up(State(state): State<AppState>, Json(body): Json<SignUpBody>) -> Result<(StatusCode, Json<Value>), AppError> {
    let email = body.email.trim().to_lowercase();
    if !valid_email(&email) {
        return Err(AppError::BadRequest("Enter an email address such as name@yourpractice.com".into()));
    }
    let source = body
        .source
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty() && s.len() <= 40)
        .unwrap_or("landing")
        .to_string();
    let plan = body
        .plan
        .as_deref()
        .map(str::trim)
        .filter(|p| !p.is_empty() && p.len() <= 40 && p.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_'))
        .map(str::to_lowercase);
    let added = sqlx::query("INSERT INTO signups (id, email, source, plan) VALUES ($1, $2, $3, $4) ON CONFLICT (lower(email)) DO NOTHING")
        .bind(Uuid::new_v4())
        .bind(&email)
        .bind(&source)
        .bind(&plan)
        .execute(&state.db)
        .await?
        .rows_affected()
        == 1;
    let status = if added { StatusCode::CREATED } else { StatusCode::OK };
    Ok((status, Json(json!({ "ok": true, "alreadySignedUp": !added }))))
}

/// One @, something on each side, a dot in the domain, no spaces, and short
/// enough for a real mailbox. The mailbox itself is checked by writing to it.
fn valid_email(email: &str) -> bool {
    let Some((local, domain)) = email.split_once('@') else { return false };
    !local.is_empty()
        && email.len() <= 254
        && local.len() <= 64
        && !domain.contains('@')
        && domain.contains('.')
        && !domain.starts_with('.')
        && !domain.ends_with('.')
        && !email.chars().any(|c| c.is_whitespace() || c.is_control())
}

async fn health(State(state): State<AppState>) -> Result<Json<Value>, AppError> {
    sqlx::query("SELECT 1").execute(&state.db).await?;
    Ok(Json(json!({
        "ok": true,
        "database": "up",
        "jevConfigured": state.jev.is_some(),
        "service": "clerkbox",
    })))
}

async fn taxonomy() -> Json<Value> {
    Json(json!({
        "reviewThreshold": taxonomy::REVIEW_CONFIDENCE,
        "folders": FOLDERS.iter().map(|f| json!({
            "slug": f.slug,
            "name": f.name,
            "description": f.description,
            "criteria": f.criteria,
        })).collect::<Vec<_>>(),
    }))
}

async fn list_clients(State(state): State<AppState>) -> Result<Json<Vec<ClientDto>>, AppError> {
    let rows = sqlx::query_as::<_, ClientSummaryRow>(
        r#"
        SELECT c.id, c.code, c.name, c.preparer, c.tax_year, c.country,
               COUNT(d.id) FILTER (WHERE d.folder_slug = 'inbox') AS inbox_count,
               COUNT(d.id) FILTER (WHERE d.folder_slug <> 'inbox') AS filed_count,
               COUNT(d.id) FILTER (WHERE d.folder_slug <> 'inbox' AND d.needs_review) AS review_count,
               MAX(d.sorted_at) AS last_worked
        FROM clients c
        LEFT JOIN documents d ON d.client_id = c.id
        GROUP BY c.id
        ORDER BY c.name
        "#,
    )
    .fetch_all(&state.db)
    .await?;
    Ok(Json(
        rows.into_iter()
            .map(|row| client_dto(row, &state.piles))
            .collect(),
    ))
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

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PreviewRuleBody {
    client_id: Option<Uuid>,
    field: String,
    operator: String,
    pattern: String,
    folder_slug: String,
}

/// What a rule would do before it is saved: every file it matches (inbox
/// included, since the same rule is also a search), how many filed ones it
/// would move, and how many it would leave alone because a person moved them.
async fn preview_rule(
    State(state): State<AppState>,
    Json(body): Json<PreviewRuleBody>,
) -> Result<Json<Value>, AppError> {
    let field = RuleField::parse(&body.field)
        .ok_or_else(|| AppError::BadRequest("Field must be vendor, filename, or text".into()))?;
    let op = RuleOp::parse(&body.operator)
        .ok_or_else(|| AppError::BadRequest("Operator must be contains or matches".into()))?;
    let pattern = body.pattern.trim();
    if pattern.is_empty() {
        return Ok(Json(json!({ "matched": 0, "wouldMove": 0, "keptByHand": 0, "waiting": 0, "documents": [] })));
    }
    if let Err(message) = rules::validate_pattern(op, pattern) {
        return Ok(Json(json!({ "error": message, "matched": 0, "wouldMove": 0, "keptByHand": 0, "waiting": 0, "documents": [] })));
    }
    if !taxonomy::is_folder(&body.folder_slug) {
        return Err(AppError::BadRequest("Unknown folder".into()));
    }
    let rule = Rule {
        id: Uuid::nil(),
        client_id: body.client_id,
        name: "preview".into(),
        field,
        op,
        pattern: pattern.to_string(),
        folder_slug: body.folder_slug.clone(),
        priority: 0,
        saved_search: false,
    };
    let rows = sqlx::query_as::<_, DocumentRow>(
        "SELECT * FROM documents WHERE ($1::uuid IS NULL OR client_id = $1) ORDER BY client_id, filename",
    )
    .bind(body.client_id)
    .fetch_all(&state.db)
    .await?;
    let (mut matched, mut would_move, mut kept, mut waiting) = (0usize, 0usize, 0usize, 0usize);
    let mut documents = Vec::new();
    for row in &rows {
        if !rules::rule_matches(&rule, &doc_from_row(row)) {
            continue;
        }
        matched += 1;
        let effect = if row.folder_slug == taxonomy::INBOX {
            waiting += 1;
            "waiting"
        } else if row.folder_slug == rule.folder_slug {
            "already"
        } else if row.classifier == "manual" && row.detail.as_deref() != Some("Confirmed by a preparer") {
            kept += 1;
            "kept"
        } else {
            would_move += 1;
            "move"
        };
        if documents.len() < 12 {
            let mut dto = serde_json::to_value(document_dto(row)).unwrap_or(Value::Null);
            if let Value::Object(map) = &mut dto {
                map.insert("effect".into(), json!(effect));
            }
            documents.push(dto);
        }
    }
    Ok(Json(json!({
        "matched": matched,
        "wouldMove": would_move,
        "keptByHand": kept,
        "waiting": waiting,
        "documents": documents,
    })))
}

/// Change a rule in place. Same checks as a new rule.
async fn update_rule(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(body): Json<NewRuleBody>,
) -> Result<Json<RuleDto>, AppError> {
    let name = body.name.trim();
    if name.is_empty() || name.len() > 80 {
        return Err(AppError::BadRequest("Name the rule in 80 characters or fewer".into()));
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
    let row = sqlx::query_as::<_, RuleRow>(
        r#"
        UPDATE rules
        SET name = $2, client_id = $3, field = $4, operator = $5, pattern = $6,
            folder_slug = $7, priority = $8, saved_search = $9
        WHERE id = $1
        RETURNING id, client_id, name, field, operator, pattern, folder_slug, priority, saved_search
        "#,
    )
    .bind(id)
    .bind(name)
    .bind(body.client_id)
    .bind(field.as_str())
    .bind(op.as_str())
    .bind(body.pattern.trim())
    .bind(&body.folder_slug)
    .bind(body.priority.unwrap_or(100).clamp(0, 1000))
    .bind(body.saved_search.unwrap_or(false))
    .fetch_optional(&state.db)
    .await?
    .ok_or(AppError::NotFound)?;
    Ok(Json(rule_dto(row)))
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
        if !taxonomy::is_listable(slug) {
            return Err(AppError::BadRequest("Unknown folder".into()));
        }
    }
    let terms = SearchTerms::parse(query.q.as_deref());
    let filter = Filter {
        client_id: Some(client_id),
        folder: folder.as_deref(),
        review: query.review,
        changed: query.changed,
    };
    let (rows, fuzzy) = search_documents(&state.db, &filter, &terms, 500).await?;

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
    let review = review_count(&state.db, client_id).await?;
    let changed = sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM documents WHERE client_id = $1 AND classifier = 'manual'")
        .bind(client_id)
        .fetch_one(&state.db)
        .await?;
    Ok(Json(json!({
        "documents": rows.iter().map(document_dto).collect::<Vec<_>>(),
        "counts": counts,
        "reviewCount": review,
        "changedCount": changed,
        "closeMatches": fuzzy,
    })))
}

/// Add files to a client's inbox. Each file is judged on its own: a good file
/// is never turned away because another one in the same drop was bad, and a
/// file the client already sent is reported instead of filed twice.
async fn upload(
    State(state): State<AppState>,
    Path(client_id): Path<Uuid>,
    multipart: Multipart,
) -> Result<Json<Value>, AppError> {
    ensure_client(&state.db, client_id).await?;
    Ok(Json(receive_files(&state, client_id, multipart, "upload").await?))
}

/// Check and store each uploaded file in the client's inbox. Shared by the
/// firm's upload and the client's share page (origin "client-share").
async fn receive_files(
    state: &AppState,
    client_id: Uuid,
    mut multipart: Multipart,
    origin: &str,
) -> Result<Value, AppError> {
    let mut added = Vec::new();
    let mut duplicates = Vec::new();
    let mut rejected = Vec::new();
    let mut also_in = Vec::new();
    let mut seen: Vec<(String, String)> = Vec::new();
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
        count += 1;
        if count > MAX_FILES {
            rejected.push(json!({ "filename": filename, "reason": "only 25 files can be added at a time" }));
            continue;
        }
        if bytes.is_empty() {
            rejected.push(json!({ "filename": filename, "reason": "the file is empty" }));
            continue;
        }
        if bytes.len() > MAX_FILE_BYTES {
            rejected.push(json!({ "filename": filename, "reason": "the file is larger than 12 MB" }));
            continue;
        }
        if ingest::is_program(&filename, &bytes) {
            rejected.push(json!({ "filename": filename, "reason": "it is a program, not a document" }));
            continue;
        }
        if ingest::is_archive(&filename, &bytes) {
            rejected.push(json!({
                "filename": filename,
                "reason": "it is a compressed folder. Unzip it and add the files inside"
            }));
            continue;
        }
        if let Some(kind) = ingest::damaged_kind(&filename, &bytes) {
            rejected.push(json!({
                "filename": filename,
                "reason": format!("it is not a readable {kind}, so it may be damaged. Ask the client for a new copy")
            }));
            continue;
        }
        let hash = ingest::content_hash(&bytes);
        if let Some((_, earlier)) = seen.iter().find(|(h, _)| *h == hash) {
            duplicates.push(json!({ "filename": filename, "existingFilename": earlier, "folderSlug": null }));
            continue;
        }
        if let Some((existing_id, existing, folder)) = sqlx::query_as::<_, (Uuid, String, String)>(
            "SELECT id, filename, folder_slug FROM documents WHERE client_id = $1 AND content_sha256 = $2 LIMIT 1",
        )
        .bind(client_id)
        .bind(&hash)
        .fetch_optional(&state.db)
        .await?
        {
            duplicates.push(json!({
                "filename": filename,
                "existingId": existing_id,
                "existingFilename": existing,
                "folderSlug": folder
            }));
            continue;
        }
        // The same file in another client is allowed (two clients can share a
        // statement) but it is often the wrong client, so say where it is.
        let elsewhere = sqlx::query_as::<_, (String, String)>(
            "SELECT c.name, d.filename FROM documents d JOIN clients c ON c.id = d.client_id
             WHERE d.content_sha256 = $1 AND d.client_id <> $2 LIMIT 1",
        )
        .bind(&hash)
        .bind(client_id)
        .fetch_optional(&state.db)
        .await?;
        let dto = store_pending(state, client_id, &filename, &bytes, origin).await?;
        if let Some((client_name, their_name)) = elsewhere {
            also_in.push(json!({ "id": dto.id, "filename": filename, "clientName": client_name, "theirFilename": their_name }));
        }
        seen.push((hash, filename));
        added.push(dto);
    }
    if added.is_empty() && duplicates.is_empty() && rejected.is_empty() {
        return Err(AppError::BadRequest("Choose one or more files to add".into()));
    }
    Ok(json!({
        "added": added,
        "duplicates": duplicates,
        "rejected": rejected,
        "alsoIn": also_in,
    }))
}

#[derive(Deserialize)]
struct SearchQuery {
    q: Option<String>,
}

/// Search every client's files at once, so a search in the wrong client
/// still finds the file and says whose it is.
async fn search_firm(
    State(state): State<AppState>,
    Query(query): Query<SearchQuery>,
) -> Result<Json<Value>, AppError> {
    let terms = SearchTerms::parse(query.q.as_deref());
    if terms.is_empty() {
        return Ok(Json(json!({ "documents": [], "closeMatches": false })));
    }
    let filter = Filter { client_id: None, folder: None, review: None, changed: None };
    let (rows, fuzzy) = search_documents(&state.db, &filter, &terms, 100).await?;
    Ok(Json(json!({
        "documents": rows.iter().map(document_dto).collect::<Vec<_>>(),
        "closeMatches": fuzzy,
    })))
}

/// What a person typed in the search box, one entry per word. Every word has
/// to match somewhere (file name, text, vendor or folder name), so "sysco
/// invoice" finds harbor-sysco-invoice.pdf.
struct SearchTerms {
    words: Vec<String>,
    /// The word again where a typo may be forgiven, else "" (never similar).
    /// Numbers stay exact: a mistyped invoice number must not find another.
    loose: Vec<String>,
    patterns: Vec<String>,
    /// Folder slugs whose name contains the word, comma-joined per word.
    folders: Vec<String>,
}

impl SearchTerms {
    fn parse(q: Option<&str>) -> Self {
        let mut words: Vec<String> = Vec::new();
        for word in q.unwrap_or("").split_whitespace().map(str::to_lowercase) {
            if !words.contains(&word) && words.len() < 8 {
                words.push(word);
            }
        }
        let patterns = words.iter().map(|w| like_pattern(w)).collect();
        let loose = words
            .iter()
            .map(|w| {
                let letters = w.chars().filter(|c| c.is_alphabetic()).count();
                if letters >= 4 && letters * 2 > w.chars().count() {
                    w.clone()
                } else {
                    String::new()
                }
            })
            .collect();
        let folders = words
            .iter()
            .map(|w| {
                if w.chars().count() < 3 {
                    return String::new();
                }
                taxonomy::FOLDERS
                    .iter()
                    .filter(|f| f.name.to_lowercase().contains(w.as_str()))
                    .map(|f| f.slug)
                    .collect::<Vec<_>>()
                    .join(",")
            })
            .collect();
        SearchTerms { words, loose, patterns, folders }
    }

    fn is_empty(&self) -> bool {
        self.words.is_empty()
    }
}

/// Which files a list shows, before the search words narrow it.
struct Filter<'a> {
    client_id: Option<Uuid>,
    folder: Option<&'a str>,
    review: Option<bool>,
    changed: Option<bool>,
}

/// Exact word-by-word search first. Only when that finds nothing, try again
/// forgiving typos, and say so: the second value is true for close matches.
async fn search_documents(
    db: &PgPool,
    filter: &Filter<'_>,
    terms: &SearchTerms,
    limit: i64,
) -> Result<(Vec<DocumentRow>, bool), AppError> {
    let exact = search_query(db, filter, terms, false, limit).await?;
    if !exact.is_empty() || terms.is_empty() {
        return Ok((exact, false));
    }
    let close = search_query(db, filter, terms, true, limit).await?;
    let fuzzy = !close.is_empty();
    Ok((close, fuzzy))
}

async fn search_query(
    db: &PgPool,
    filter: &Filter<'_>,
    terms: &SearchTerms,
    fuzzy: bool,
    limit: i64,
) -> Result<Vec<DocumentRow>, AppError> {
    let rows = sqlx::query_as::<_, DocumentRow>(
        r#"
        SELECT * FROM documents d
        WHERE ($1::uuid IS NULL OR d.client_id = $1)
          AND ($2::text IS NULL OR d.folder_slug = $2)
          AND ($3::bool IS NULL OR d.needs_review = $3)
          AND ($9::bool IS NULL OR (d.classifier = 'manual') = $9)
          AND NOT EXISTS (
            SELECT 1 FROM unnest($4::text[], $5::text[], $6::text[]) AS t(word, pat, folders)
            WHERE NOT (
              d.filename ILIKE t.pat ESCAPE '\'
              OR d.text_content ILIKE t.pat ESCAPE '\'
              OR COALESCE(d.vendor, '') ILIKE t.pat ESCAPE '\'
              OR d.folder_slug = ANY(string_to_array(t.folders, ','))
              OR ($7 AND word_similarity(t.word, lower(d.filename || ' ' || COALESCE(d.vendor, ''))) >= 0.3)
            )
          )
        ORDER BY
          CASE WHEN $7 THEN -(
            SELECT COALESCE(sum(word_similarity(t.word, lower(d.filename || ' ' || COALESCE(d.vendor, '')))), 0)
            FROM unnest($4::text[]) AS t(word)
          ) ELSE 0 END,
          COALESCE(d.sorted_at, d.created_at) DESC,
          d.filename
        LIMIT $8
        "#,
    )
    .bind(filter.client_id)
    .bind(filter.folder)
    .bind(filter.review)
    .bind(&terms.loose)
    .bind(&terms.patterns)
    .bind(&terms.folders)
    .bind(fuzzy)
    .bind(limit)
    .bind(filter.changed)
    .fetch_all(db)
    .await?;
    Ok(rows)
}

/// Sort every file waiting in a client's inbox, streaming each one as it is
/// filed. Rules first, then Jev, then keywords, exactly as before.
async fn sort_inbox(
    State(state): State<AppState>,
    Path(client_id): Path<Uuid>,
) -> Result<Response, AppError> {
    ensure_client(&state.db, client_id).await?;
    let (tx, rx) = tokio::sync::mpsc::channel::<Event>(16);
    tokio::spawn(async move {
        let worker_state = state.clone();
        let worker_tx = tx.clone();
        let worker = tokio::spawn(async move { run_sort(&worker_state, client_id, &worker_tx).await });
        let message = match worker.await {
            Ok(Ok(())) => return,
            Ok(Err(AppError::BadRequest(message))) => message,
            Ok(Err(_)) => "The inbox could not be sorted. Try again.".to_string(),
            Err(err) => {
                // The worker panicked: hand back whatever it had claimed.
                tracing::error!(error = %err, "sort worker stopped");
                let _ = sqlx::query(
                    "UPDATE documents SET classifier = 'pending' WHERE client_id = $1 AND classifier = 'sorting'",
                )
                .bind(client_id)
                .execute(&state.db)
                .await;
                "The sort stopped part way. Files not sorted are still in the inbox.".to_string()
            }
        };
        let _ = tx.send(Event::default().event("error").data(message)).await;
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

async fn run_sort(
    state: &AppState,
    client_id: Uuid,
    tx: &tokio::sync::mpsc::Sender<Event>,
) -> Result<(), AppError> {
    let waiting = sqlx::query_scalar::<_, Uuid>(
        "SELECT id FROM documents WHERE client_id = $1 AND classifier = 'pending' ORDER BY filename",
    )
    .bind(client_id)
    .fetch_all(&state.db)
    .await?;
    let _ = tx
        .send(
            Event::default()
                .event("start")
                .data(json!({ "total": waiting.len() }).to_string()),
        )
        .await;

    let rules = load_rules(&state.db).await?;
    let mut filed = 0usize;
    let mut review = 0usize;
    for id in waiting {
        // Claim the file so a second sort running at the same time skips it.
        let Some(row) = sqlx::query_as::<_, DocumentRow>(
            "UPDATE documents SET classifier = 'sorting' WHERE id = $1 AND classifier = 'pending' RETURNING *",
        )
        .bind(id)
        .fetch_optional(&state.db)
        .await?
        else {
            continue;
        };
        let saved = match classify_waiting(state, client_id, &row, &rules).await {
            Ok(Some(saved)) => saved,
            // Someone moved or deleted it while it was being read: theirs wins.
            Ok(None) => continue,
            Err(err) => {
                let _ = sqlx::query("UPDATE documents SET classifier = 'pending' WHERE id = $1")
                    .bind(id)
                    .execute(&state.db)
                    .await;
                return Err(err);
            }
        };
        filed += 1;
        if saved.needs_review {
            review += 1;
        }
        let _ = tx
            .send(
                Event::default()
                    .event("filed")
                    .data(serde_json::to_string(&document_dto(&saved)).unwrap_or_else(|_| "{}".into())),
            )
            .await;
    }
    let _ = tx
        .send(
            Event::default().event("done").data(
                json!({
                    "count": filed,
                    "review": review,
                    "jevConfigured": state.jev.is_some(),
                })
                .to_string(),
            ),
        )
        .await;
    Ok(())
}

async fn classify_waiting(
    state: &AppState,
    client_id: Uuid,
    row: &DocumentRow,
    rules: &[Rule],
) -> Result<Option<DocumentRow>, AppError> {
    let country = client_country(&state.db, client_id).await?;
    let doc = extract::analyze_in(&row.filename, &row.text_content, Some(&country));
    let ruled = rules::first_match(rules, client_id, &doc).is_some();
    let (ai, note) = if ruled {
        (None, None)
    } else {
        let bytes = tokio::fs::read(&row.storage_path).await.unwrap_or_default();
        ask_jev(state, &row.filename, &bytes, &doc).await
    };
    let decision = decide::decide(&doc, client_id, rules, ai.as_ref(), note.as_deref());
    tracing::info!(
        filename = %row.filename,
        folder = %decision.folder,
        source = decision.source.as_str(),
        confidence = decision.confidence,
        "sorted"
    );
    file_document(&state.db, row.id, &decision).await
}

/// Put the fictional year-end pile back in its client's inbox, so the demo can
/// be run again without restarting anything. Earlier copies are removed first.
async fn restore_sample_pile(
    State(state): State<AppState>,
    Path(client_id): Path<Uuid>,
) -> Result<Json<Value>, AppError> {
    let client = ensure_client(&state.db, client_id).await?;
    let pile = state
        .piles
        .iter()
        .find(|pile| pile.client == client.code)
        .ok_or_else(|| AppError::BadRequest(format!("{} has no sample pile", client.name)))?;
    let old = sqlx::query_scalar::<_, String>(
        "DELETE FROM documents WHERE client_id = $1 AND origin = 'sample-pile' RETURNING storage_path",
    )
    .bind(client_id)
    .fetch_all(&state.db)
    .await?;
    for path in &old {
        let _ = tokio::fs::remove_file(path).await;
    }
    let added = load_pile(&state, client_id, pile).await?;
    Ok(Json(json!({ "added": added })))
}

async fn load_pile(state: &AppState, client_id: Uuid, pile: &PileConfig) -> Result<usize, AppError> {
    let dir = state.samples_dir.join(&pile.dir);
    let mut names = Vec::new();
    let mut rd = tokio::fs::read_dir(&dir)
        .await
        .map_err(|_| AppError::BadRequest(format!("The sample pile is missing at {}", dir.display())))?;
    while let Some(entry) = rd.next_entry().await? {
        let name = entry.file_name().to_string_lossy().to_string();
        if entry.file_type().await?.is_file() && !name.starts_with('.') {
            names.push(name);
        }
    }
    names.sort();
    for name in &names {
        let bytes = tokio::fs::read(dir.join(name)).await?;
        store_pending(state, client_id, name, &bytes, "sample-pile").await?;
    }
    Ok(names.len())
}

/// The words Clerkbox read from a file, for the file panel when the browser
/// cannot show the file itself (a spreadsheet, say).
async fn document_text(State(state): State<AppState>, Path(id): Path<Uuid>) -> Result<Response, AppError> {
    let text = sqlx::query_scalar::<_, String>("SELECT text_content FROM documents WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.db)
        .await?
        .ok_or(AppError::NotFound)?;
    Ok(([(header::CONTENT_TYPE, "text/plain; charset=utf-8")], text).into_response())
}

/// Read a file's words on a blocking thread: PDF and spreadsheet parsing is
/// CPU work and must not hold up the requests sharing the async threads.
async fn read_text(filename: &str, bytes: &[u8]) -> String {
    let (name, data) = (filename.to_string(), bytes.to_vec());
    tokio::task::spawn_blocking(move || ingest::text_from_bytes(&name, &data))
        .await
        .unwrap_or_default()
}

async fn apply_rules(
    State(state): State<AppState>,
    Path(client_id): Path<Uuid>,
) -> Result<Json<Value>, AppError> {
    ensure_client(&state.db, client_id).await?;
    let rules = load_rules(&state.db).await?;
    // A file a preparer only kept (said yes to) follows a newer rule; a file
    // a preparer moved by hand stays put, and the answer says how many.
    let rows = sqlx::query_as::<_, DocumentRow>(
        "SELECT * FROM documents WHERE client_id = $1 AND classifier NOT IN ('pending', 'sorting') ORDER BY created_at",
    )
    .bind(client_id)
    .fetch_all(&state.db)
    .await?;
    let mut updated = Vec::new();
    let mut kept_by_hand = Vec::new();
    for row in rows {
        let doc = doc_from_row(&row);
        let Some(rule) = rules::first_match(&rules, client_id, &doc) else {
            continue;
        };
        // Nothing would change: same folder, and either a person decided it,
        // this rule already did, or nothing is waiting to be checked.
        let same = row.folder_slug == rule.folder_slug;
        if same && (row.classifier == "manual" || (row.classifier == "rule" && row.rule_id == Some(rule.id)) || !row.needs_review) {
            continue;
        }
        if row.classifier == "manual" && row.detail.as_deref() != Some("Confirmed by a preparer") {
            kept_by_hand.push(json!({ "id": row.id, "filename": row.filename, "folderSlug": row.folder_slug, "ruleFolder": rule.folder_slug }));
            continue;
        }
        let decision = decide::decide(&doc, client_id, &rules, None, None);
        let saved = update_decision(&state.db, row.id, &decision).await?;
        updated.push(document_dto(&saved));
    }
    Ok(Json(json!({
        "updated": updated.len(),
        "documents": updated,
        "movedByHand": kept_by_hand,
    })))
}

async fn move_document(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(body): Json<MoveBody>,
) -> Result<Json<DocumentDto>, AppError> {
    if body.folder_slug == taxonomy::INBOX {
        // Back to the pile: the next sort decides again.
        let row = sqlx::query_as::<_, DocumentRow>(
            r#"
            UPDATE documents
            SET folder_slug = 'inbox',
                classifier = 'pending',
                confidence = 0,
                needs_review = false,
                rule_id = NULL,
                rule_name = NULL,
                detail = 'Waiting in the inbox.',
                model = NULL,
                belongs_noul = NULL,
                probabilities = NULL,
                previous = NULL,
                sorted_at = NULL
            WHERE id = $1
            RETURNING *
            "#,
        )
        .bind(id)
        .fetch_optional(&state.db)
        .await?
        .ok_or(AppError::NotFound)?;
        return Ok(Json(document_dto(&row)));
    }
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
            -- SET reads the row as it was, so this tells a move from a confirm,
            -- and keeps Clerkbox's own decision from before the first hand move.
            detail = CASE WHEN folder_slug = $1 THEN 'Confirmed by a preparer' ELSE 'Moved by a preparer' END,
            previous = CASE
                WHEN folder_slug = $1 OR classifier = 'manual' THEN previous
                ELSE jsonb_build_object(
                    'folderSlug', folder_slug, 'classifier', classifier, 'confidence', confidence,
                    'needsReview', needs_review, 'ruleId', rule_id, 'ruleName', rule_name,
                    'detail', detail, 'model', model, 'belongsNoul', belongs_noul,
                    'probabilities', probabilities)
            END,
            model = NULL,
            belongs_noul = NULL,
            sorted_at = now()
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

/// Undo a move: put a document back exactly as it was filed, review flag and
/// reason included, rather than marking the way back as another manual move.
async fn restore_decision(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(body): Json<RestoreBody>,
) -> Result<Json<DocumentDto>, AppError> {
    let source = decide::Source::parse(&body.classifier)
        .ok_or_else(|| AppError::BadRequest("Unknown classifier".into()))?;
    let waiting = body.folder_slug == taxonomy::INBOX;
    if !taxonomy::is_listable(&body.folder_slug) || waiting != (source == decide::Source::Pending) {
        return Err(AppError::BadRequest("That folder and classifier do not go together".into()));
    }
    if !(0.0..=1.0).contains(&body.confidence) {
        return Err(AppError::BadRequest("Confidence must be between 0 and 1".into()));
    }
    let row = sqlx::query_as::<_, DocumentRow>(
        r#"
        UPDATE documents
        SET folder_slug = $2,
            classifier = $3,
            confidence = $4,
            needs_review = $5,
            rule_id = $6,
            rule_name = $7,
            detail = $8,
            model = $9,
            belongs_noul = $10,
            probabilities = $11,
            -- Back to a hand move: that move's own "Clerkbox had filed it in" still holds.
            previous = CASE WHEN $3 = 'manual' THEN previous ELSE NULL END,
            sorted_at = CASE WHEN $2 = 'inbox' THEN NULL ELSE COALESCE(sorted_at, now()) END
        WHERE id = $1 AND classifier <> 'sorting'
        RETURNING *
        "#,
    )
    .bind(id)
    .bind(&body.folder_slug)
    .bind(source.as_str())
    .bind(body.confidence)
    .bind(body.needs_review && !waiting)
    .bind(body.rule_id)
    .bind(&body.rule_name)
    .bind(&body.detail)
    .bind(&body.model)
    .bind(body.belongs_noul)
    .bind(&body.probabilities)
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
    serve_file(&row.0, &row.1, None).await
}

/// Send a stored file. Only types a browser shows without running anything
/// open in the tab; everything else (HTML, SVG, scripts, office files)
/// downloads, and the sandbox policy stops any script if a browser renders
/// it anyway. `name` sets the file name the browser saves it under.
async fn serve_file(storage_path: &str, mime: &str, name: Option<&str>) -> Result<Response, AppError> {
    let bytes = tokio::fs::read(storage_path).await.map_err(|_| AppError::NotFound)?;
    let inline = ingest::safe_inline(mime) && name.is_none();
    let mut response = bytes.into_response();
    let headers = response.headers_mut();
    let content_type = if ingest::safe_inline(mime) { mime } else { "application/octet-stream" };
    headers.insert(
        header::CONTENT_TYPE,
        header::HeaderValue::from_str(content_type)
            .unwrap_or(header::HeaderValue::from_static("application/octet-stream")),
    );
    let disposition = match name {
        Some(name) => {
            let safe: String = name.chars().filter(|c| c.is_ascii_graphic() || *c == ' ').filter(|c| *c != '"' && *c != '\\').collect();
            format!("attachment; filename=\"{safe}\"")
        }
        None if inline => "inline".into(),
        None => "attachment".into(),
    };
    headers.insert(
        header::CONTENT_DISPOSITION,
        header::HeaderValue::from_str(&disposition).unwrap_or(header::HeaderValue::from_static("attachment")),
    );
    headers.insert(header::X_CONTENT_TYPE_OPTIONS, header::HeaderValue::from_static("nosniff"));
    if !inline {
        headers.insert(header::CONTENT_SECURITY_POLICY, header::HeaderValue::from_static("sandbox"));
    }
    Ok(response)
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
    let text = read_text(filename, bytes).await;
    let country = client_country(&state.db, client_id).await?;
    let doc = extract::analyze_in(filename, &text, Some(&country));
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
        &ingest::content_hash(bytes),
        currency_for(&text, &country),
    )
    .await?;
    Ok(document_dto(&row))
}

/// Keep a file in the inbox without sorting it. The text layer is read now so
/// the pile is searchable before anyone presses Sort.
async fn store_pending(
    state: &AppState,
    client_id: Uuid,
    filename: &str,
    bytes: &[u8],
    origin: &str,
) -> Result<DocumentDto, AppError> {
    let text = read_text(filename, bytes).await;
    let country = client_country(&state.db, client_id).await?;
    let doc = extract::analyze_in(filename, &text, Some(&country));
    let decision = decide::pending(&doc);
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
        &ingest::content_hash(bytes),
        currency_for(&text, &country),
    )
    .await?;
    Ok(document_dto(&row))
}

async fn ask_jev(
    state: &AppState,
    filename: &str,
    bytes: &[u8],
    doc: &DocText,
) -> (Option<clerkbox_api::decide::AiAnswer>, Option<String>) {
    let Some(jev) = &state.jev else {
        // AI off is how the firm set Clerkbox up, not something to explain on every file.
        return (None, None);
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
            (None, Some("The AI could not be reached, so Clerkbox went by the words in the file.".into()))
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
    content_sha256: &str,
    currency: &str,
) -> Result<DocumentRow, AppError> {
    let row = sqlx::query_as::<_, DocumentRow>(
        r#"
        INSERT INTO documents (
            id, client_id, folder_slug, filename, mime, byte_size, storage_path, text_content,
            vendor, amount_cents, doc_date, confidence, classifier, rule_id, rule_name, detail,
            needs_review, belongs_noul, model, probabilities, origin, sorted_at, content_sha256, currency
        )
        VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8,
            $9, $10, $11, $12, $13, $14, $15, $16,
            $17, $18, $19, $20, $21,
            CASE WHEN $3 = 'inbox' THEN NULL ELSE now() END,
            $22, $23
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
    .bind(content_sha256)
    .bind(currency)
    .fetch_one(db)
    .await?;
    Ok(row)
}

/// File a claimed inbox document with everything the decision carries. Returns
/// None when the claim is gone because the file was moved or deleted meanwhile.
async fn file_document(db: &PgPool, id: Uuid, decision: &Decision) -> Result<Option<DocumentRow>, AppError> {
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
            doc_date = COALESCE($11, doc_date),
            belongs_noul = $12,
            model = $13,
            probabilities = $14,
            sorted_at = now()
        WHERE id = $1 AND classifier = 'sorting'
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
    .bind(decision.belongs_noul)
    .bind(&decision.model)
    .bind(&decision.probabilities)
    .fetch_optional(db)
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
    let manifest = read_manifest(&state.samples_dir).await?;

    let mut ids = std::collections::HashMap::new();
    for client in &manifest.clients {
        let id = sqlx::query_scalar::<_, Uuid>(
            "INSERT INTO clients (code, name, preparer, tax_year, country) VALUES ($1, $2, $3, $4, $5) RETURNING id",
        )
        .bind(&client.code)
        .bind(&client.name)
        .bind(&client.preparer)
        .bind(client.tax_year)
        .bind(&client.country)
        .fetch_one(&state.db)
        .await?;
        for (position, item) in client.checklist.iter().enumerate() {
            sqlx::query("INSERT INTO checklist_items (client_id, label, doc_type, position) VALUES ($1, $2, $3, $4)")
                .bind(id)
                .bind(&item.label)
                .bind(&item.doc_type)
                .bind(position as i32)
                .execute(&state.db)
                .await?;
        }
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
        // depend on the network. Sorting the inbox is the live call.
        store_classified(state, client_id, &filename, &bytes, "seed", &loaded, false).await?;
    }
    for file in &manifest.prepared {
        let client_id = *ids
            .get(&file.client)
            .ok_or_else(|| AppError::BadRequest(format!("Unknown client {}", file.client)))?;
        let path = state.samples_dir.join(&file.file);
        let bytes = tokio::fs::read(&path).await.map_err(|_| {
            AppError::BadRequest(format!("Missing sample {}", path.display()))
        })?;
        let filename = clean_filename(&file.file);
        let dto = store_pending(state, client_id, &filename, &bytes, "firm").await?;
        sqlx::query(
            "UPDATE documents SET folder_slug = 'other', classifier = 'manual', confidence = 1, needs_review = false,
                    detail = 'Prepared by your firm for the client', ready_for_client = true, sorted_at = now()
             WHERE id = $1",
        )
        .bind(dto.id)
        .execute(&state.db)
        .await?;
    }
    tracing::info!(clients = ids.len(), "seeded demo firm");
    Ok(())
}

async fn read_manifest(samples_dir: &FsPath) -> Result<Manifest, AppError> {
    let path = samples_dir.join("manifest.json");
    let raw = tokio::fs::read_to_string(&path)
        .await
        .map_err(|_| AppError::BadRequest(format!("Sample manifest missing at {}", path.display())))?;
    serde_json::from_str(&raw)
        .map_err(|err| AppError::BadRequest(format!("Sample manifest is invalid ({err})")))
}

/// On every boot: hand back any file a crashed sort left claimed, and if the
/// pile client has no documents at all, put the sample pile in its inbox.
async fn recover_and_bootstrap(state: &AppState) -> Result<(), AppError> {
    let stuck = sqlx::query("UPDATE documents SET classifier = 'pending' WHERE classifier = 'sorting'")
        .execute(&state.db)
        .await?
        .rows_affected();
    if stuck > 0 {
        tracing::warn!(stuck, "returned interrupted files to the inbox");
    }
    let unhashed = sqlx::query_as::<_, (Uuid, String)>(
        "SELECT id, storage_path FROM documents WHERE content_sha256 IS NULL",
    )
    .fetch_all(&state.db)
    .await?;
    for (id, path) in unhashed {
        if let Ok(bytes) = tokio::fs::read(&path).await {
            sqlx::query("UPDATE documents SET content_sha256 = $2 WHERE id = $1")
                .bind(id)
                .bind(ingest::content_hash(&bytes))
                .execute(&state.db)
                .await?;
        }
    }
    for pile in &state.piles {
        let Some(client_id) = sqlx::query_scalar::<_, Uuid>("SELECT id FROM clients WHERE code = $1")
            .bind(&pile.client)
            .fetch_optional(&state.db)
            .await?
        else {
            continue;
        };
        let existing = sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM documents WHERE client_id = $1 AND origin <> 'firm'")
            .bind(client_id)
            .fetch_one(&state.db)
            .await?;
        if existing == 0 {
            let added = load_pile(state, client_id, pile).await?;
            tracing::info!(client = %pile.client, added, "a sample pile is waiting in the inbox");
        }
    }
    Ok(())
}

async fn client_country(db: &PgPool, client_id: Uuid) -> Result<String, AppError> {
    Ok(sqlx::query_scalar::<_, String>("SELECT country FROM clients WHERE id = $1")
        .bind(client_id)
        .fetch_optional(db)
        .await?
        .unwrap_or_else(default_country))
}

async fn ensure_client(db: &PgPool, id: Uuid) -> Result<ClientRow, AppError> {
    sqlx::query_as::<_, ClientRow>(
        "SELECT code, name FROM clients WHERE id = $1",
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

async fn review_count(db: &PgPool, client_id: Uuid) -> Result<i64, AppError> {
    Ok(sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM documents WHERE client_id = $1 AND needs_review AND folder_slug <> 'inbox'",
    )
    .bind(client_id)
    .fetch_one(db)
    .await?)
}

async fn folder_counts(db: &PgPool, client_id: Uuid) -> Result<Value, AppError> {
    let rows = sqlx::query("SELECT folder_slug, COUNT(*)::bigint AS n FROM documents WHERE client_id = $1 GROUP BY folder_slug")
        .bind(client_id)
        .fetch_all(db)
        .await?;
    let mut counts = serde_json::Map::new();
    counts.insert(taxonomy::INBOX.into(), json!(0));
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
        currency: row
            .currency
            .clone()
            .unwrap_or_else(|| currency_for(&row.text_content, "US").to_string()),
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
        sorted_at: row.sorted_at,
        previous: row.previous.clone(),
        display_name: row.display_name.clone(),
        ready_for_client: row.ready_for_client,
        record: record_of(row, None),
    }
}

/// The record view of a stored document. `tax_year` is the client's, when known.
fn record_of(row: &DocumentRow, tax_year: Option<i32>) -> Record {
    records::record(&records::Source {
        filename: &row.filename,
        text: &row.text_content,
        vendor: row.vendor.as_deref(),
        folder: &row.folder_slug,
        doc_date: row.doc_date,
        tax_year,
    })
}

fn client_dto(row: ClientSummaryRow, piles: &[PileConfig]) -> ClientDto {
    ClientDto {
        has_sample_pile: piles.iter().any(|pile| pile.client == row.code),
        id: row.id,
        code: row.code,
        name: row.name,
        preparer: row.preparer,
        tax_year: row.tax_year,
        country: row.country,
        inbox_count: row.inbox_count,
        filed_count: row.filed_count,
        review_count: row.review_count,
        last_worked: row.last_worked,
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
    if collapsed.chars().count() <= 500 {
        return collapsed;
    }
    let cut: String = collapsed.chars().take(500).collect();
    // End on a whole word and say there is more.
    let trimmed = cut.rsplit_once(' ').map(|(head, _)| head).unwrap_or(&cut);
    format!("{trimmed}…")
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shipped_manifest_parses_and_names_a_real_pile() {
        let samples = FsPath::new(env!("CARGO_MANIFEST_DIR")).join("../samples");
        let raw = std::fs::read_to_string(samples.join("manifest.json")).expect("manifest");
        let manifest: Manifest = serde_json::from_str(&raw).expect("manifest parses");
        let piles = manifest.all_piles();
        assert!(!piles.is_empty(), "the demo client has a pile");
        for client in &manifest.clients {
            assert!(["US", "UK", "CA", "AU"].contains(&client.country.as_str()), "{} has a known country", client.code);
        }
        for pile in &piles {
            assert!(manifest.clients.iter().any(|c| c.code == pile.client));
            let files = std::fs::read_dir(samples.join(&pile.dir)).expect("pile dir").count();
            assert!(files >= 5, "the pile should look like a pile, found {files}");
        }
        for file in &manifest.library {
            assert!(samples.join(&file.file).is_file(), "missing {}", file.file);
        }
    }

    #[test]
    fn landing_emails_are_checked_loosely() {
        assert!(valid_email("dana@fernhill-tax.com"));
        assert!(valid_email("a.b+pilot@example.com"));
        assert!(!valid_email("ploy"));
        assert!(!valid_email("ploy@office"));
        assert!(!valid_email("ploy @office.com"));
        assert!(!valid_email("@office.com"));
        assert!(!valid_email("ploy@@office.com"));
    }

    use axum::body::Body;
    use axum::http::{Request, StatusCode};
    use http_body_util::BodyExt;
    use tower::ServiceExt;

    /// State whose database is never reached: for requests a guard refuses
    /// before any query runs.
    fn offline_state() -> AppState {
        let db = sqlx::postgres::PgPoolOptions::new()
            .acquire_timeout(Duration::from_millis(200))
            .connect_lazy("postgres://nobody:nothing@127.0.0.1:9/none")
            .expect("lazy pool");
        state_with(db)
    }

    fn state_with(db: PgPool) -> AppState {
        let dir = std::env::temp_dir().join(format!("clerkbox-test-{}", Uuid::new_v4()));
        AppState {
            db,
            jev: None,
            data_dir: dir.clone(),
            samples_dir: dir,
            piles: Vec::new(),
            limits: std::sync::Arc::new(auth::Limits::default()),
            cookie_secure: false,
        }
    }

    const ORIGIN: &str = "http://localhost:8080";

    async fn send(app: &Router, request: Request<Body>) -> (StatusCode, axum::http::HeaderMap, Value) {
        let response = app.clone().oneshot(request).await.expect("response");
        let status = response.status();
        let headers = response.headers().clone();
        let bytes = response.into_body().collect().await.expect("body").to_bytes();
        let body = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
        (status, headers, body)
    }

    fn get(uri: &str) -> Request<Body> {
        Request::get(uri).body(Body::empty()).unwrap()
    }

    #[tokio::test]
    async fn the_firm_api_refuses_requests_without_a_session() {
        let app = app(offline_state(), ORIGIN);
        let id = Uuid::new_v4();
        let firm_routes = [
            ("GET", "/api/clients".to_string()),
            ("GET", "/api/rules".to_string()),
            ("GET", "/api/taxonomy".to_string()),
            ("GET", "/api/search?q=w2".to_string()),
            ("GET", "/api/auth/me".to_string()),
            ("GET", format!("/api/clients/{id}/documents")),
            ("POST", format!("/api/clients/{id}/sort")),
            ("GET", format!("/api/clients/{id}/checklist")),
            ("POST", format!("/api/clients/{id}/shares")),
            ("DELETE", format!("/api/shares/{id}")),
            ("GET", format!("/api/documents/{id}/file")),
            ("PATCH", format!("/api/documents/{id}/ready")),
        ];
        for (method, uri) in firm_routes {
            let request = Request::builder().method(method).uri(&uri).body(Body::empty()).unwrap();
            let (status, _, body) = send(&app, request).await;
            assert_eq!(status, StatusCode::UNAUTHORIZED, "{method} {uri}");
            assert_eq!(body["error"], "Sign in to Clerkbox first");
        }
        // A forged or malformed cookie is no better than none.
        let forged = Request::get("/api/clients").header("cookie", "clerkbox_session=not-a-token").body(Body::empty()).unwrap();
        assert_eq!(send(&app, forged).await.0, StatusCode::UNAUTHORIZED);
    }

    #[tokio::test]
    async fn a_share_needs_its_token_in_the_header_not_the_path() {
        let app = app(offline_state(), ORIGIN);
        let id = Uuid::new_v4();
        assert_eq!(send(&app, get("/api/share")).await.0, StatusCode::UNAUTHORIZED);
        assert_eq!(send(&app, get(&format!("/api/share/files/{id}"))).await.0, StatusCode::UNAUTHORIZED);
        let upload = Request::post("/api/share/upload").body(Body::empty()).unwrap();
        assert_eq!(send(&app, upload).await.0, StatusCode::UNAUTHORIZED);
        // The old path form no longer exists, so a token in a URL opens nothing.
        let token = clerkbox_api::security::new_token();
        assert_eq!(send(&app, get(&format!("/api/share/{token}"))).await.0, StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn cors_answers_only_the_configured_origin() {
        let app = app(offline_state(), ORIGIN);
        let preflight = |origin: &str| {
            Request::builder()
                .method("OPTIONS")
                .uri("/api/share")
                .header("origin", origin)
                .header("access-control-request-method", "GET")
                .header("access-control-request-headers", "x-share-token")
                .body(Body::empty())
                .unwrap()
        };
        let (_, ours, _) = send(&app, preflight(ORIGIN)).await;
        assert_eq!(ours.get("access-control-allow-origin").unwrap(), ORIGIN);
        assert_eq!(ours.get("access-control-allow-credentials").unwrap(), "true");
        let (_, theirs, _) = send(&app, preflight("https://evil.example")).await;
        assert!(theirs.get("access-control-allow-origin").is_none());
    }

    #[tokio::test]
    async fn share_requests_are_rate_limited_per_address() {
        let app = app(offline_state(), ORIGIN);
        let from = |ip: &str| Request::get("/api/share").header("x-real-ip", ip).body(Body::empty()).unwrap();
        for _ in 0..60 {
            assert_eq!(send(&app, from("203.0.113.7")).await.0, StatusCode::UNAUTHORIZED);
        }
        let (status, headers, _) = send(&app, from("203.0.113.7")).await;
        assert_eq!(status, StatusCode::TOO_MANY_REQUESTS);
        assert!(headers.get("retry-after").is_some());
        assert_eq!(send(&app, from("203.0.113.8")).await.0, StatusCode::UNAUTHORIZED);
    }

    /// A fresh, migrated database for one test, from CLERKBOX_TEST_DATABASE_URL
    /// (a Postgres URL whose user may create databases). Without it the
    /// database tests are skipped, so `make test` runs anywhere; CI sets it.
    async fn test_db() -> Option<PgPool> {
        let Ok(admin_url) = std::env::var("CLERKBOX_TEST_DATABASE_URL") else {
            eprintln!("CLERKBOX_TEST_DATABASE_URL is not set; skipping a database test");
            return None;
        };
        let admin = PgPoolOptions::new().max_connections(1).connect(&admin_url).await.expect("test database server");
        let name = format!("clerkbox_test_{}", Uuid::new_v4().simple());
        sqlx::query(&format!("CREATE DATABASE {name}")).execute(&admin).await.expect("create test database");
        let mut url = url_without_db(&admin_url);
        url.push_str(&name);
        let pool = PgPoolOptions::new().max_connections(4).connect(&url).await.expect("connect test database");
        sqlx::migrate!("./migrations").run(&pool).await.expect("migrate");
        Some(pool)
    }

    /// `postgres://u:p@host:5432/` from `postgres://u:p@host:5432/postgres?…`.
    fn url_without_db(url: &str) -> String {
        let base = url.split('?').next().unwrap_or(url);
        let cut = base.rfind('/').map_or(base.len(), |i| i + 1);
        base[..cut].to_string()
    }

    fn json_post(uri: &str, body: Value) -> Request<Body> {
        Request::post(uri).header("content-type", "application/json").body(Body::from(body.to_string())).unwrap()
    }

    #[tokio::test]
    async fn the_owner_signs_in_and_out() {
        let Some(db) = test_db().await else { return };
        auth::seed_owner_with(&db, "Dana@Fernhill-Tax.example", "clerkbox-demo-2025").await.unwrap();
        let app = app(state_with(db), ORIGIN);

        let wrong = json_post("/api/auth/login", json!({ "email": "dana@fernhill-tax.example", "password": "nope" }));
        let (status, headers, body) = send(&app, wrong).await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
        assert!(headers.get("set-cookie").is_none());
        assert_eq!(body["error"], "That email and password don't match");
        let stranger = json_post("/api/auth/login", json!({ "email": "who@example.com", "password": "clerkbox-demo-2025" }));
        assert_eq!(send(&app, stranger).await.0, StatusCode::UNAUTHORIZED);

        let right = json_post("/api/auth/login", json!({ "email": " DANA@fernhill-tax.example ", "password": "clerkbox-demo-2025" }));
        let (status, headers, body) = send(&app, right).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["email"], "dana@fernhill-tax.example");
        let cookie = headers.get("set-cookie").unwrap().to_str().unwrap().to_string();
        assert!(cookie.contains("HttpOnly") && cookie.contains("SameSite=Lax"));
        let session = cookie.split(';').next().unwrap().to_string();

        let with = |uri: &str| Request::get(uri).header("cookie", &session).body(Body::empty()).unwrap();
        let (status, _, me) = send(&app, with("/api/auth/me")).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(me["email"], "dana@fernhill-tax.example");
        assert_eq!(send(&app, with("/api/clients")).await.0, StatusCode::OK);

        let logout = Request::post("/api/auth/logout").header("cookie", &session).body(Body::empty()).unwrap();
        let (status, headers, _) = send(&app, logout).await;
        assert_eq!(status, StatusCode::NO_CONTENT);
        assert!(headers.get("set-cookie").unwrap().to_str().unwrap().contains("Max-Age=0"));
        assert_eq!(send(&app, with("/api/clients")).await.0, StatusCode::UNAUTHORIZED);
    }

    #[tokio::test]
    async fn expired_and_revoked_links_do_not_open() {
        let Some(db) = test_db().await else { return };
        let client: Uuid = sqlx::query_scalar(
            "INSERT INTO clients (code, name, preparer, tax_year, country) VALUES ('t', 'Test Client LLC', 'Dana', 2025, 'US') RETURNING id",
        )
        .fetch_one(&db)
        .await
        .unwrap();
        let share = |expires: &'static str, revoked: &'static str| {
            let db = db.clone();
            async move {
                let token = clerkbox_api::security::new_token();
                sqlx::query(&format!(
                    "INSERT INTO client_shares (client_id, token_hash, expires_at, revoked_at) VALUES ($1, $2, {expires}, {revoked})"
                ))
                .bind(client)
                .bind(clerkbox_api::security::token_hash(&token))
                .execute(&db)
                .await
                .unwrap();
                token
            }
        };
        let open = share("now() + interval '7 days'", "NULL").await;
        let forever = share("NULL", "NULL").await;
        let expired = share("now() - interval '1 minute'", "NULL").await;
        let revoked = share("now() + interval '7 days'", "now()").await;
        let app = app(state_with(db), ORIGIN);
        let view = |token: &str| Request::get("/api/share").header("x-share-token", token).body(Body::empty()).unwrap();

        let (status, _, body) = send(&app, view(&open)).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["clientName"], "Test Client LLC");
        assert_eq!(send(&app, view(&forever)).await.0, StatusCode::OK);
        for token in [&expired, &revoked, &"0".repeat(64)] {
            let (status, _, body) = send(&app, view(token)).await;
            assert_eq!(status, StatusCode::NOT_FOUND);
            assert_eq!(body["error"], "Not found");
        }
    }

    #[test]
    fn a_bare_dollar_takes_the_clients_currency() {
        assert_eq!(currency_for("Total: $212.40", "CA"), "CAD");
        assert_eq!(currency_for("Total: $86.40", "US"), "USD");
        assert_eq!(currency_for("Total: £1,284.60", "US"), "GBP");
        assert_eq!(home_currency("AU"), "AUD");
        assert!(!valid_email("ploy@office.com."));
    }

    #[test]
    fn pile_defaults_to_ortiz_inbox() {
        let pile = PileConfig::default();
        assert_eq!(pile.client, "ortiz");
        assert_eq!(pile.dir, "inbox");
    }
}
