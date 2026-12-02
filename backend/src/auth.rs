//! Firm sign-in and the guards in front of the API.
//!
//! One owner account is created on boot from `CLERKBOX_ADMIN_EMAIL` and
//! `CLERKBOX_ADMIN_PASSWORD` (argon2id). Signing in sets an HttpOnly,
//! SameSite=Lax session cookie whose token is stored only as a SHA-256.
//! Every firm route sits behind `require_firm`; the client share routes,
//! health, sign-in and the landing page's sign-up stay public, and the public
//! ones that take input are rate-limited per client address.

use crate::{AppError, AppState};
use axum::extract::{Request, State};
use axum::http::{header, HeaderMap, HeaderValue, StatusCode};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use axum::Json;
use chrono::{Duration as ChronoDuration, Utc};
use clerkbox_api::security::{
    clear_session_cookie, cookie_value, decoy_hash, hash_password, new_token, plausible_token, session_cookie,
    token_hash, verify_password, RateLimiter, SESSION_COOKIE, SESSION_DAYS,
};
use serde::Deserialize;
use serde_json::json;
use sqlx::PgPool;
use std::net::SocketAddr;
use std::time::Duration;
use uuid::Uuid;

/// Requests per minute per client address, by kind.
pub struct Limits {
    pub login: RateLimiter,
    pub share: RateLimiter,
    pub signup: RateLimiter,
}

impl Default for Limits {
    fn default() -> Self {
        Self {
            login: RateLimiter::new(10, Duration::from_secs(60)),
            share: RateLimiter::new(60, Duration::from_secs(60)),
            signup: RateLimiter::new(10, Duration::from_secs(60)),
        }
    }
}

/// Who is asking: nginx's `X-Real-IP` when the API sits behind it (it is not
/// published on its own in Compose), else the socket address.
pub fn client_ip(headers: &HeaderMap, request: &Request) -> String {
    headers
        .get("x-real-ip")
        .and_then(|v| v.to_str().ok())
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .map(str::to_string)
        .or_else(|| {
            request
                .extensions()
                .get::<axum::extract::ConnectInfo<SocketAddr>>()
                .map(|info| info.0.ip().to_string())
        })
        .unwrap_or_else(|| "unknown".into())
}

fn too_many(wait: Duration) -> Response {
    let mut response = (
        StatusCode::TOO_MANY_REQUESTS,
        Json(json!({ "error": "Too many tries. Wait a minute and try again." })),
    )
        .into_response();
    let secs = wait.as_secs().max(1).to_string();
    if let Ok(value) = HeaderValue::from_str(&secs) {
        response.headers_mut().insert(header::RETRY_AFTER, value);
    }
    response
}

async fn limited(limiter: &RateLimiter, bucket: &str, request: Request, next: Next) -> Response {
    let key = format!("{bucket}:{}", client_ip(request.headers(), &request));
    match limiter.check(&key) {
        Ok(()) => next.run(request).await,
        Err(wait) => too_many(wait),
    }
}

pub async fn limit_login(State(state): State<AppState>, request: Request, next: Next) -> Response {
    limited(&state.limits.login, "login", request, next).await
}

pub async fn limit_share(State(state): State<AppState>, request: Request, next: Next) -> Response {
    limited(&state.limits.share, "share", request, next).await
}

pub async fn limit_signup(State(state): State<AppState>, request: Request, next: Next) -> Response {
    limited(&state.limits.signup, "signup", request, next).await
}

/// The signed-in owner, put on the request by `require_firm`.
#[derive(Clone)]
pub struct FirmUser {
    pub email: String,
}

async fn session_user(db: &PgPool, headers: &HeaderMap) -> Result<Option<FirmUser>, AppError> {
    let Some(token) = headers
        .get(header::COOKIE)
        .and_then(|v| v.to_str().ok())
        .and_then(|cookies| cookie_value(cookies, SESSION_COOKIE))
        .filter(|token| plausible_token(token))
    else {
        return Ok(None);
    };
    let row = sqlx::query_scalar::<_, String>(
        "SELECT u.email FROM firm_sessions s JOIN firm_users u ON u.id = s.user_id
         WHERE s.token_hash = $1 AND s.expires_at > now()",
    )
    .bind(token_hash(token))
    .fetch_optional(db)
    .await?;
    Ok(row.map(|email| FirmUser { email }))
}

/// 401 unless the request carries a live session cookie.
pub async fn require_firm(State(state): State<AppState>, mut request: Request, next: Next) -> Result<Response, AppError> {
    let user = session_user(&state.db, request.headers()).await?.ok_or(AppError::Unauthorized)?;
    request.extensions_mut().insert(user);
    Ok(next.run(request).await)
}

#[derive(Deserialize)]
pub struct LoginBody {
    email: String,
    password: String,
}

/// Check a password on a blocking thread: argon2 is deliberately slow.
async fn password_matches(password: String, hash: String) -> bool {
    tokio::task::spawn_blocking(move || verify_password(&password, &hash))
        .await
        .unwrap_or(false)
}

pub async fn login(State(state): State<AppState>, Json(body): Json<LoginBody>) -> Result<Response, AppError> {
    let email = body.email.trim().to_lowercase();
    let user = sqlx::query_as::<_, (Uuid, String, String)>(
        "SELECT id, email, password_hash FROM firm_users WHERE lower(email) = $1",
    )
    .bind(&email)
    .fetch_optional(&state.db)
    .await?;
    // An unknown email still costs one verification, so the answer takes the
    // same time either way and says nothing about which part was wrong.
    let hash = user.as_ref().map(|u| u.2.clone()).unwrap_or_else(|| decoy_hash().to_string());
    let ok = password_matches(body.password, hash).await && user.is_some();
    let Some((id, email, _)) = user.filter(|_| ok) else {
        return Err(AppError::WrongLogin);
    };
    let token = new_token();
    sqlx::query("INSERT INTO firm_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)")
        .bind(token_hash(&token))
        .bind(id)
        .bind(Utc::now() + ChronoDuration::days(SESSION_DAYS))
        .execute(&state.db)
        .await?;
    sqlx::query("DELETE FROM firm_sessions WHERE expires_at <= now()").execute(&state.db).await?;
    let mut response = Json(json!({ "email": email })).into_response();
    if let Ok(cookie) = HeaderValue::from_str(&session_cookie(&token, state.cookie_secure)) {
        response.headers_mut().insert(header::SET_COOKIE, cookie);
    }
    Ok(response)
}

pub async fn logout(State(state): State<AppState>, headers: HeaderMap) -> Result<Response, AppError> {
    if let Some(token) = headers
        .get(header::COOKIE)
        .and_then(|v| v.to_str().ok())
        .and_then(|cookies| cookie_value(cookies, SESSION_COOKIE))
    {
        sqlx::query("DELETE FROM firm_sessions WHERE token_hash = $1")
            .bind(token_hash(token))
            .execute(&state.db)
            .await?;
    }
    let mut response = StatusCode::NO_CONTENT.into_response();
    if let Ok(cookie) = HeaderValue::from_str(&clear_session_cookie(state.cookie_secure)) {
        response.headers_mut().insert(header::SET_COOKIE, cookie);
    }
    Ok(response)
}

pub async fn me(axum::Extension(user): axum::Extension<FirmUser>) -> Json<serde_json::Value> {
    Json(json!({ "email": user.email }))
}

/// Create or update the owner account from the environment. With no email or
/// password set, nobody can sign in, and the log says why.
pub async fn seed_owner(db: &PgPool) -> Result<(), AppError> {
    let email = std::env::var("CLERKBOX_ADMIN_EMAIL").unwrap_or_default().trim().to_lowercase();
    let password = std::env::var("CLERKBOX_ADMIN_PASSWORD").unwrap_or_default();
    if email.is_empty() || password.is_empty() {
        tracing::warn!("CLERKBOX_ADMIN_EMAIL or CLERKBOX_ADMIN_PASSWORD is not set, so nobody can sign in");
        return Ok(());
    }
    seed_owner_with(db, &email, &password).await
}

/// Create the owner, or update its password when it changed.
pub async fn seed_owner_with(db: &PgPool, email: &str, password: &str) -> Result<(), AppError> {
    let email = email.trim().to_lowercase();
    let password = password.to_string();
    if password.len() < 8 {
        tracing::warn!("CLERKBOX_ADMIN_PASSWORD is shorter than 8 characters; choose a longer one");
    }
    let existing = sqlx::query_as::<_, (Uuid, String)>("SELECT id, password_hash FROM firm_users WHERE lower(email) = $1")
        .bind(&email)
        .fetch_optional(db)
        .await?;
    match existing {
        Some((_, hash)) if password_matches(password.clone(), hash.clone()).await => {}
        Some((id, _)) => {
            let hash = hash_password(&password).map_err(AppError::BadRequest)?;
            sqlx::query("UPDATE firm_users SET password_hash = $2 WHERE id = $1").bind(id).bind(hash).execute(db).await?;
            // A changed password signs every browser out.
            sqlx::query("DELETE FROM firm_sessions WHERE user_id = $1").bind(id).execute(db).await?;
            tracing::info!(%email, "owner password updated from the environment");
        }
        None => {
            let hash = hash_password(&password).map_err(AppError::BadRequest)?;
            sqlx::query("INSERT INTO firm_users (email, password_hash) VALUES ($1, $2)")
                .bind(&email)
                .bind(hash)
                .execute(db)
                .await?;
            tracing::info!(%email, "owner account created");
        }
    }
    Ok(())
}
