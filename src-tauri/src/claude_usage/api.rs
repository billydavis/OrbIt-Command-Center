//! Reading Claude plan usage straight from Anthropic, the way Claude Code's
//! own `/usage` does: the sign-in Claude Code keeps in
//! `~/.claude/.credentials.json`, sent to `/api/oauth/usage`.
//!
//! That address isn't documented for outside use, so everything here is
//! forgiving: a field that's missing or shaped differently just means no
//! reading, never a crash. The token is only ever read, never refreshed —
//! refreshing rotates the refresh token, and two programs doing that to the
//! same file can sign one of them out. Whatever Claude program is open keeps
//! it fresh; when it has expired, the caller waits.

use std::path::PathBuf;
use std::time::Duration;

use serde::Deserialize;
use serde_json::Value;

const USAGE_URL: &str = "https://api.anthropic.com/api/oauth/usage";
const BETA_HEADER: &str = "oauth-2025-04-20";
const TIMEOUT: Duration = Duration::from_secs(10);

/// A token this close to expiring is treated as expired already, so a check
/// doesn't race it.
const EXPIRY_MARGIN_MS: u64 = 60_000;

/// One usage window: percent used (0-100) and when it resets, Unix seconds.
#[derive(Debug, Clone, PartialEq)]
pub struct Window {
    pub percent: f64,
    pub resets_at: Option<i64>,
}

/// The two windows a Claude Usage screen shows. Either can be missing (an
/// Enterprise plan has neither).
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Usage {
    pub session: Option<Window>,
    pub week: Option<Window>,
}

#[derive(Debug, Clone, PartialEq)]
pub enum CheckError {
    /// No Claude sign-in on this PC (or it isn't a claude.ai sign-in).
    NoSignIn,
    /// The saved token has expired and nothing has refreshed it yet.
    Expired,
    /// Anthropic turned the token down.
    Unauthorized,
    /// Too many requests (HTTP 429).
    RateLimited,
    Http(u16),
    Network(String),
    /// The credentials file or the answer couldn't be read.
    Unreadable(String),
}

impl CheckError {
    /// Waiting on something outside the app (a sign-in, a refresh), rather
    /// than a failed check. These don't count against the backoff.
    pub fn is_waiting(&self) -> bool {
        matches!(self, CheckError::NoSignIn | CheckError::Expired)
    }
}

impl std::fmt::Display for CheckError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            CheckError::NoSignIn => write!(f, "No Claude sign-in found on this PC. Sign in to Claude Code once."),
            CheckError::Expired => {
                write!(f, "Your Claude sign-in needs refreshing. Opening Claude will do it.")
            }
            CheckError::Unauthorized => write!(f, "Anthropic didn't accept your Claude sign-in."),
            CheckError::RateLimited => write!(f, "Anthropic asked for fewer checks. Checking less often."),
            CheckError::Http(code) => write!(f, "Anthropic answered with an error (HTTP {code})."),
            CheckError::Network(msg) => write!(f, "Couldn't reach Anthropic: {msg}"),
            CheckError::Unreadable(msg) => write!(f, "Couldn't read the usage: {msg}"),
        }
    }
}

/// Where Claude Code keeps its sign-in: `CLAUDE_CONFIG_DIR` if set, else
/// `.claude` in the user's home folder.
pub fn credentials_path() -> Option<PathBuf> {
    if let Some(dir) = std::env::var_os("CLAUDE_CONFIG_DIR") {
        return Some(PathBuf::from(dir).join(".credentials.json"));
    }
    std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .map(|home| PathBuf::from(home).join(".claude").join(".credentials.json"))
}

#[derive(Deserialize)]
struct Credentials {
    #[serde(rename = "claudeAiOauth")]
    oauth: Option<OAuth>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct OAuth {
    access_token: Option<String>,
    /// Milliseconds since the epoch.
    expires_at: Option<u64>,
}

/// Reads the access token from the credentials file, if there's one that
/// hasn't expired.
pub fn read_token(path: Option<PathBuf>, now_ms: u64) -> Result<String, CheckError> {
    let path = path.ok_or(CheckError::NoSignIn)?;
    let text = match std::fs::read_to_string(&path) {
        Ok(text) => text,
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => return Err(CheckError::NoSignIn),
        Err(err) => return Err(CheckError::Unreadable(err.to_string())),
    };
    token_from(&text, now_ms)
}

fn token_from(text: &str, now_ms: u64) -> Result<String, CheckError> {
    let creds: Credentials = serde_json::from_str(text)
        .map_err(|_| CheckError::Unreadable("the Claude sign-in file isn't in a shape this app knows".into()))?;
    let oauth = creds.oauth.ok_or(CheckError::NoSignIn)?;
    let token = oauth.access_token.filter(|t| !t.is_empty()).ok_or(CheckError::NoSignIn)?;
    if oauth.expires_at.is_some_and(|at| at <= now_ms + EXPIRY_MARGIN_MS) {
        return Err(CheckError::Expired);
    }
    Ok(token)
}

pub fn client() -> reqwest::Client {
    reqwest::Client::builder()
        .timeout(TIMEOUT)
        .user_agent(concat!("OrbIt-Command-Center/", env!("CARGO_PKG_VERSION")))
        .build()
        .unwrap_or_default()
}

/// One request to the usage address.
pub async fn fetch(http: &reqwest::Client, token: &str) -> Result<Usage, CheckError> {
    let response = http
        .get(USAGE_URL)
        .bearer_auth(token)
        .header("anthropic-beta", BETA_HEADER)
        .send()
        .await
        .map_err(|err| CheckError::Network(err.without_url().to_string()))?;
    match response.status().as_u16() {
        200..=299 => {}
        401 | 403 => return Err(CheckError::Unauthorized),
        429 => return Err(CheckError::RateLimited),
        code => return Err(CheckError::Http(code)),
    }
    let body: Value = response
        .json()
        .await
        .map_err(|_| CheckError::Unreadable("the answer wasn't JSON".into()))?;
    Ok(parse_usage(&body))
}

/// Picks the two windows out of the answer. The answer carries plenty more
/// (credits, experimental fields); only `five_hour` and `seven_day` are
/// relied on, as the fields most likely to stay put.
pub fn parse_usage(body: &Value) -> Usage {
    Usage { session: parse_window(&body["five_hour"]), week: parse_window(&body["seven_day"]) }
}

fn parse_window(value: &Value) -> Option<Window> {
    let percent = value["utilization_precise"]
        .as_f64()
        .or_else(|| value["utilization"].as_f64())
        .filter(|p| p.is_finite())?;
    let resets_at = value["resets_at"].as_str().and_then(parse_timestamp);
    Some(Window { percent, resets_at })
}

/// Unix seconds from an ISO 8601 timestamp like
/// `2026-12-12T19:00:00.235810+00:00` (fractions dropped, any offset or `Z`).
pub fn parse_timestamp(s: &str) -> Option<i64> {
    let s = s.trim();
    if s.len() < 19 || !s.is_ascii() {
        return None;
    }
    let b = s.as_bytes();
    if b[4] != b'-' || b[7] != b'-' || !matches!(b[10], b'T' | b't' | b' ') || b[13] != b':' || b[16] != b':' {
        return None;
    }
    let num = |range: std::ops::Range<usize>| s[range].parse::<i64>().ok();
    let (year, month, day) = (num(0..4)?, num(5..7)?, num(8..10)?);
    let (hour, minute, second) = (num(11..13)?, num(14..16)?, num(17..19)?);
    if !(1..=12).contains(&month) || !(1..=31).contains(&day) || hour > 23 || minute > 59 || second > 60 {
        return None;
    }

    // Skip a fraction, then read the offset.
    let mut rest = &s[19..];
    if let Some(frac) = rest.strip_prefix('.') {
        let digits = frac.bytes().take_while(u8::is_ascii_digit).count();
        if digits == 0 {
            return None;
        }
        rest = &frac[digits..];
    }
    let offset = match rest {
        "Z" | "z" => 0,
        _ if rest.len() == 6 && rest.as_bytes()[3] == b':' => {
            let sign = match rest.as_bytes()[0] {
                b'+' => 1,
                b'-' => -1,
                _ => return None,
            };
            let hours = rest[1..3].parse::<i64>().ok()?;
            let minutes = rest[4..6].parse::<i64>().ok()?;
            sign * (hours * 3600 + minutes * 60)
        }
        _ => return None,
    };

    Some(days_from_civil(year, month, day) * 86_400 + hour * 3600 + minute * 60 + second - offset)
}

/// Days since 1970-01-01 for a proleptic Gregorian date (Howard Hinnant's
/// `days_from_civil`).
fn days_from_civil(year: i64, month: i64, day: i64) -> i64 {
    let y = if month <= 2 { year - 1 } else { year };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let mp = (month + 9) % 12;
    let doy = (153 * mp + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn timestamps_parse_with_fractions_and_offsets() {
        assert_eq!(parse_timestamp("1970-01-01T00:00:00Z"), Some(0));
        assert_eq!(parse_timestamp("2026-12-12T19:00:00.235810+00:00"), Some(1_797_102_000));
        assert_eq!(parse_timestamp("2026-12-12T14:00:00-05:00"), Some(1_797_102_000));
        assert_eq!(parse_timestamp("2024-02-29T12:00:00+00:00"), Some(1_709_208_000));
        for bad in ["", "soon", "2026-12-12", "2026-13-01T00:00:00Z", "2026-12-12T19:00:00", "2026-12-12T19:00:00.Z"] {
            assert_eq!(parse_timestamp(bad), None, "{bad:?} should not parse");
        }
    }

    #[test]
    fn usage_comes_from_the_two_windows_preferring_precise_percentages() {
        let body = json!({
            "five_hour": { "utilization": 11.0, "utilization_precise": 10.8, "resets_at": "2026-12-12T19:00:00.235810+00:00" },
            "seven_day": { "utilization": 3.0, "resets_at": null },
            "seven_day_opus": null,
            "limits": [],
        });
        assert_eq!(
            parse_usage(&body),
            Usage {
                session: Some(Window { percent: 10.8, resets_at: Some(1_797_102_000) }),
                week: Some(Window { percent: 3.0, resets_at: None }),
            }
        );
    }

    #[test]
    fn missing_or_null_windows_give_no_reading() {
        assert_eq!(parse_usage(&json!({ "five_hour": null })), Usage::default());
        assert_eq!(parse_usage(&json!({ "five_hour": { "utilization": "lots" } })), Usage::default());
        assert_eq!(parse_usage(&json!([])), Usage::default());
    }

    #[test]
    fn tokens_are_read_only_while_still_good() {
        let file = |expires: u64| {
            format!(r#"{{"claudeAiOauth":{{"accessToken":"abc","refreshToken":"r","expiresAt":{expires}}},"mcpOAuth":{{}}}}"#)
        };
        assert_eq!(token_from(&file(10_000_000), 1_000_000), Ok("abc".into()));
        assert_eq!(token_from(&file(1_030_000), 1_000_000), Err(CheckError::Expired));
        assert_eq!(token_from(r#"{"mcpOAuth":{}}"#, 0), Err(CheckError::NoSignIn));
        assert!(matches!(token_from("not json", 0), Err(CheckError::Unreadable(_))));
    }
}
