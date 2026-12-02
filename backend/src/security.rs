//! Small, dependency-light building blocks for the firm login and client
//! share links: password hashing, random tokens, cookie parsing, share
//! expiry and an in-memory rate limiter. Nothing here touches the network or
//! the database, so all of it is unit-tested.

use argon2::password_hash::rand_core::OsRng;
use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use argon2::Argon2;
use chrono::{DateTime, Duration as ChronoDuration, Utc};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use uuid::Uuid;

/// The session cookie the firm app signs in with.
pub const SESSION_COOKIE: &str = "clerkbox_session";

/// How long a firm session lasts before signing in again.
pub const SESSION_DAYS: i64 = 7;

/// Header a client's share page sends its token in, so the token never sits
/// in a request path (and so never in an access log).
pub const SHARE_TOKEN_HEADER: &str = "x-share-token";

/// PHC string (`$argon2id$…`) for a password, with a fresh random salt.
pub fn hash_password(password: &str) -> Result<String, String> {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|hash| hash.to_string())
        .map_err(|err| err.to_string())
}

/// True when `password` matches the stored PHC hash. A malformed hash is a
/// mismatch, never a panic.
pub fn verify_password(password: &str, hash: &str) -> bool {
    PasswordHash::new(hash)
        .map(|parsed| Argon2::default().verify_password(password.as_bytes(), &parsed).is_ok())
        .unwrap_or(false)
}

/// A hash no real password matches, verified when the email is unknown so a
/// wrong email takes as long as a wrong password.
pub fn decoy_hash() -> &'static str {
    use std::sync::OnceLock;
    static DECOY: OnceLock<String> = OnceLock::new();
    DECOY.get_or_init(|| hash_password(&Uuid::new_v4().to_string()).unwrap_or_default())
}

/// 64 hex characters from two random v4 UUIDs (244 random bits).
pub fn new_token() -> String {
    format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple())
}

/// Tokens are stored only as their SHA-256, so the database alone opens nothing.
pub fn token_hash(token: &str) -> String {
    hex::encode(Sha256::digest(token.as_bytes()))
}

/// A token is exactly what `new_token` makes; anything else is not looked up.
pub fn plausible_token(token: &str) -> bool {
    token.len() == 64 && token.chars().all(|c| c.is_ascii_hexdigit())
}

/// The value of one cookie from a `Cookie:` header.
pub fn cookie_value<'a>(header: &'a str, name: &str) -> Option<&'a str> {
    header.split(';').map(str::trim).find_map(|pair| {
        let (key, value) = pair.split_once('=')?;
        (key.trim() == name).then(|| value.trim())
    })
}

/// `Set-Cookie` for a new session: HttpOnly, SameSite=Lax, Secure over HTTPS.
pub fn session_cookie(token: &str, secure: bool) -> String {
    format!(
        "{SESSION_COOKIE}={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={}{}",
        SESSION_DAYS * 24 * 3600,
        if secure { "; Secure" } else { "" }
    )
}

/// `Set-Cookie` that removes the session cookie.
pub fn clear_session_cookie(secure: bool) -> String {
    format!(
        "{SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0{}",
        if secure { "; Secure" } else { "" }
    )
}

/// How long a new share link lasts. The firm picks 7, 30 or 90 days, or
/// "until turned off"; anything else is refused.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ShareLifetime {
    Days(u32),
    UntilTurnedOff,
}

pub const DEFAULT_SHARE_DAYS: u32 = 30;

impl ShareLifetime {
    /// `None` (nothing chosen) is the 30-day default; `Some(0)` is "until
    /// turned off"; 7, 30 and 90 are the offered choices.
    pub fn from_days(days: Option<u32>) -> Result<Self, String> {
        match days {
            None => Ok(Self::Days(DEFAULT_SHARE_DAYS)),
            Some(0) => Ok(Self::UntilTurnedOff),
            Some(d @ (7 | 30 | 90)) => Ok(Self::Days(d)),
            Some(_) => Err("A link lasts 7, 30 or 90 days, or until you turn it off".into()),
        }
    }

    pub fn expires_at(self, now: DateTime<Utc>) -> Option<DateTime<Utc>> {
        match self {
            Self::Days(days) => Some(now + ChronoDuration::days(days as i64)),
            Self::UntilTurnedOff => None,
        }
    }
}

/// A share opens only while it is neither turned off nor past its expiry.
pub fn share_is_open(revoked_at: Option<DateTime<Utc>>, expires_at: Option<DateTime<Utc>>, now: DateTime<Utc>) -> bool {
    revoked_at.is_none() && expires_at.is_none_or(|at| at > now)
}

/// A fixed-window counter per key (bucket and client address). Good enough to
/// slow down password guessing and link probing on a single server; it lives
/// in memory and resets when the API restarts.
pub struct RateLimiter {
    limit: u32,
    window: Duration,
    hits: Mutex<HashMap<String, (Instant, u32)>>,
}

impl RateLimiter {
    pub fn new(limit: u32, window: Duration) -> Self {
        Self { limit, window, hits: Mutex::new(HashMap::new()) }
    }

    /// Ok while `key` is under its limit; otherwise how long until it may try again.
    pub fn check(&self, key: &str) -> Result<(), Duration> {
        self.check_at(key, Instant::now())
    }

    pub fn check_at(&self, key: &str, now: Instant) -> Result<(), Duration> {
        let mut hits = self.hits.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        if hits.len() > 10_000 {
            let window = self.window;
            hits.retain(|_, (start, _)| now.duration_since(*start) < window);
        }
        let entry = hits.entry(key.to_string()).or_insert((now, 0));
        if now.duration_since(entry.0) >= self.window {
            *entry = (now, 0);
        }
        if entry.1 >= self.limit {
            return Err(self.window.saturating_sub(now.duration_since(entry.0)));
        }
        entry.1 += 1;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn passwords_hash_with_argon2_and_verify() {
        let hash = hash_password("correct horse").unwrap();
        assert!(hash.starts_with("$argon2id$"));
        assert!(verify_password("correct horse", &hash));
        assert!(!verify_password("wrong horse", &hash));
        assert!(!verify_password("correct horse", "not a hash"));
        assert_ne!(hash, hash_password("correct horse").unwrap(), "each hash has its own salt");
        assert!(!verify_password("", decoy_hash()));
    }

    #[test]
    fn tokens_are_random_and_stored_hashed() {
        let a = new_token();
        assert!(plausible_token(&a));
        assert_ne!(a, new_token());
        assert_eq!(token_hash(&a).len(), 64);
        assert_ne!(token_hash(&a), a);
        assert!(!plausible_token("demo"));
        assert!(!plausible_token(&"g".repeat(64)));
    }

    #[test]
    fn session_cookie_is_http_only_and_lax() {
        let cookie = session_cookie("abc", false);
        assert!(cookie.contains("HttpOnly"));
        assert!(cookie.contains("SameSite=Lax"));
        assert!(!cookie.contains("Secure"));
        assert!(session_cookie("abc", true).ends_with("; Secure"));
        assert!(clear_session_cookie(false).contains("Max-Age=0"));
        assert_eq!(cookie_value("a=1; clerkbox_session=xyz; b=2", SESSION_COOKIE), Some("xyz"));
        assert_eq!(cookie_value("a=1", SESSION_COOKIE), None);
    }

    #[test]
    fn share_lifetimes_and_expiry() {
        let now = Utc::now();
        assert_eq!(ShareLifetime::from_days(None), Ok(ShareLifetime::Days(30)));
        assert_eq!(ShareLifetime::from_days(Some(7)), Ok(ShareLifetime::Days(7)));
        assert_eq!(ShareLifetime::from_days(Some(0)), Ok(ShareLifetime::UntilTurnedOff));
        assert!(ShareLifetime::from_days(Some(365)).is_err());
        assert_eq!(ShareLifetime::UntilTurnedOff.expires_at(now), None);
        assert_eq!(ShareLifetime::Days(7).expires_at(now), Some(now + ChronoDuration::days(7)));
        assert!(share_is_open(None, None, now));
        assert!(share_is_open(None, Some(now + ChronoDuration::seconds(1)), now));
        assert!(!share_is_open(None, Some(now - ChronoDuration::seconds(1)), now));
        assert!(!share_is_open(Some(now), None, now));
    }

    #[test]
    fn rate_limiter_blocks_after_the_limit_and_resets() {
        let limiter = RateLimiter::new(3, Duration::from_secs(60));
        let start = Instant::now();
        for _ in 0..3 {
            assert!(limiter.check_at("login:1.2.3.4", start).is_ok());
        }
        assert!(limiter.check_at("login:1.2.3.4", start).is_err());
        assert!(limiter.check_at("login:5.6.7.8", start).is_ok(), "other addresses are separate");
        assert!(limiter.check_at("login:1.2.3.4", start + Duration::from_secs(61)).is_ok());
    }
}
