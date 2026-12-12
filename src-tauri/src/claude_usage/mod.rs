//! Claude plan usage, checked by the app itself so a Claude Usage screen
//! stays current wherever Claude is used — the desktop app included, not
//! only Claude Code in a terminal (whose status line can also publish it,
//! examples/claude-usage-statusline.ps1). It publishes the same four
//! `claude.*` feeds that script does (docs/feeds-api.md).
//!
//! Off until the frontend turns it on (the setting lives with the others in
//! the webview). How often it checks: schedule.rs.

mod api;
mod schedule;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::Notify;

use crate::feeds::FeedHints;
use crate::state::AppState;
use api::Usage;
use schedule::{Backoff, Outcome};

/// Emitted with a `ClaudeUsageStatus` whenever the status changes.
pub const STATUS_EVENT: &str = "claude-usage://status";

const FEED_SESSION: &str = "claude.session";
const FEED_WEEK: &str = "claude.week";
const FEED_SESSION_RESETS: &str = "claude.sessionResetsAt";
const FEED_WEEK_RESETS: &str = "claude.weekResetsAt";

#[derive(Debug, Clone, Copy, Serialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum CheckState {
    /// Turned off.
    Off,
    /// A check is under way.
    Checking,
    /// The last check worked.
    Ok,
    /// Nothing to check with yet: no sign-in, or it needs refreshing.
    Waiting,
    /// The last check failed.
    Error,
}

/// What the Claude Usage form shows about the checks.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ClaudeUsageStatus {
    pub state: CheckState,
    /// Why it's waiting or what went wrong.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
    /// Wall-clock milliseconds of the last check that worked.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_checked_at: Option<u64>,
    /// Wall-clock milliseconds of the next check, while on.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub next_check_at: Option<u64>,
    /// The current wait between checks, before any reset shortens it.
    pub interval_secs: u64,
}

impl Default for ClaudeUsageStatus {
    fn default() -> Self {
        ClaudeUsageStatus {
            state: CheckState::Off,
            message: None,
            last_checked_at: None,
            next_check_at: None,
            interval_secs: schedule::MIN_INTERVAL.as_secs(),
        }
    }
}

/// Lives in `AppState`; the commands and the check loop share it.
#[derive(Default)]
pub struct ClaudeUsage {
    enabled: AtomicBool,
    /// Wakes the loop for a check right away (turned on, or "Check now").
    /// A `Notify` keeps one wake-up for later if the loop is busy checking.
    wake: Notify,
    inner: Mutex<Inner>,
}

#[derive(Default)]
struct Inner {
    backoff: Backoff,
    /// Someone asked for this check (turned on, or "Check now"): whatever it
    /// finds, the next wait is the shortest.
    asked: bool,
    last: Option<Usage>,
    status: ClaudeUsageStatus,
}

impl ClaudeUsage {
    pub fn status(&self) -> ClaudeUsageStatus {
        self.inner.lock().expect("claude usage mutex poisoned").status.clone()
    }

    pub fn set_enabled(&self, enabled: bool) {
        let was = self.enabled.swap(enabled, Ordering::Relaxed);
        if enabled && !was {
            self.inner.lock().expect("claude usage mutex poisoned").asked = true;
        }
        if enabled != was {
            self.wake.notify_one();
        }
    }

    /// Checks right away and goes back to checking often.
    pub fn check_now(&self) {
        if self.enabled.load(Ordering::Relaxed) {
            self.inner.lock().expect("claude usage mutex poisoned").asked = true;
            self.wake.notify_one();
        }
    }

    fn update_status(&self, app: &AppHandle, change: impl FnOnce(&mut ClaudeUsageStatus)) {
        let status = {
            let mut inner = self.inner.lock().expect("claude usage mutex poisoned");
            change(&mut inner.status);
            inner.status.interval_secs = inner.backoff.interval().as_secs();
            inner.status.clone()
        };
        let _ = app.emit(STATUS_EVENT, status);
    }
}

pub fn spawn(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let http = api::client();
        loop {
            let usage = &app.state::<AppState>().claude_usage;
            if !usage.enabled.load(Ordering::Relaxed) {
                usage.update_status(&app, |s| {
                    s.state = CheckState::Off;
                    s.message = None;
                    s.next_check_at = None;
                });
                usage.wake.notified().await;
                continue;
            }

            check(&app, &http).await;

            let delay = {
                let inner = usage.inner.lock().expect("claude usage mutex poisoned");
                schedule::next_delay(inner.backoff.interval(), now_secs(), inner.last.as_ref())
            };
            usage.update_status(&app, |s| s.next_check_at = Some(now_millis() + delay.as_millis() as u64));
            tokio::select! {
                _ = tokio::time::sleep(delay) => {}
                _ = usage.wake.notified() => {}
            }
        }
    });
}

/// One check: read the sign-in, ask for the usage, publish what changed and
/// move the backoff along.
async fn check(app: &AppHandle, http: &reqwest::Client) {
    let state = app.state::<AppState>();
    let usage = &state.claude_usage;
    // Taken now, not after: a "Check now" pressed mid-check belongs to the
    // check its wake-up starts next.
    let asked = std::mem::take(&mut usage.inner.lock().expect("claude usage mutex poisoned").asked);
    usage.update_status(app, |s| s.state = CheckState::Checking);

    let result = match api::read_token(api::credentials_path(), now_millis()) {
        Ok(token) => api::fetch(http, &token).await,
        Err(err) => Err(err),
    };

    // `fresh`: anything at all differs from last time, reset times included,
    // so the feeds get it. Only a percentage change resets the backoff.
    let fresh = {
        let mut inner = usage.inner.lock().expect("claude usage mutex poisoned");
        let (outcome, fresh) = match &result {
            Ok(next) => {
                let changed = schedule::usage_changed(inner.last.as_ref(), next);
                let fresh = inner.last.as_ref() != Some(next);
                inner.last = Some(next.clone());
                (if changed { Outcome::Changed } else { Outcome::Unchanged }, fresh)
            }
            // A failed check (network, 429, ...) backs off like "no change".
            Err(err) if err.is_waiting() => (Outcome::Waiting, false),
            Err(_) => (Outcome::Unchanged, false),
        };
        if asked {
            inner.backoff.reset();
        } else {
            inner.backoff.record(outcome);
        }
        fresh
    };

    match result {
        Ok(next) => {
            if fresh {
                publish(&state, &next);
            }
            usage.update_status(app, |s| {
                s.state = CheckState::Ok;
                s.message = None;
                s.last_checked_at = Some(now_millis());
            });
        }
        Err(err) => {
            let kind = if err.is_waiting() { CheckState::Waiting } else { CheckState::Error };
            usage.update_status(app, |s| {
                s.state = kind;
                s.message = Some(err.to_string());
            });
        }
    }
}

/// The same feeds, labels and rounding as examples/claude-usage-statusline.ps1.
fn publish(state: &AppState, usage: &Usage) {
    let windows = [
        (&usage.session, FEED_SESSION, FEED_SESSION_RESETS, "Claude session"),
        (&usage.week, FEED_WEEK, FEED_WEEK_RESETS, "Claude week"),
    ];
    for (window, feed, resets_feed, label) in windows {
        let Some(window) = window else { continue };
        let hints = FeedHints { label: Some(label.into()), min: Some(0.0), max: Some(100.0) };
        let _ = state.feeds.push_external(feed, (window.percent * 10.0).round() / 10.0, hints);
        if let Some(at) = window.resets_at {
            let _ = state.feeds.push_external(resets_feed, at as f64, FeedHints::default());
        }
    }
}

fn now_millis() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or(Duration::ZERO).as_millis() as u64
}

fn now_secs() -> i64 {
    (now_millis() / 1000) as i64
}
