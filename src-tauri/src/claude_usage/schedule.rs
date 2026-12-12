//! When to check usage next. Quick while the numbers are moving, slower and
//! slower while they aren't: each check that finds no change doubles the
//! wait, up to `MAX_INTERVAL`, and one that finds a change (or "Check now")
//! drops it back to `MIN_INTERVAL`. A check is also made just after a window
//! resets, when its percentage drops, so the screen doesn't sit on the old
//! number for a long wait.

use std::time::Duration;

use super::api::Usage;

pub const MIN_INTERVAL: Duration = Duration::from_secs(60);
pub const MAX_INTERVAL: Duration = Duration::from_secs(15 * 60);

/// How long after a reset time to check, giving Anthropic a moment to roll
/// the window over.
const AFTER_RESET: Duration = Duration::from_secs(30);

/// Percentages closer than this count as unchanged.
const EPSILON: f64 = 0.05;

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Outcome {
    /// The usage moved.
    Changed,
    /// Same usage, or a failed check: wait longer next time.
    Unchanged,
    /// Nothing to check with yet (no sign-in, or it needs refreshing):
    /// keep the wait as it is.
    Waiting,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Backoff {
    interval: Duration,
}

impl Default for Backoff {
    fn default() -> Self {
        Backoff { interval: MIN_INTERVAL }
    }
}

impl Backoff {
    pub fn interval(&self) -> Duration {
        self.interval
    }

    pub fn record(&mut self, outcome: Outcome) {
        self.interval = match outcome {
            Outcome::Changed => MIN_INTERVAL,
            Outcome::Unchanged => (self.interval * 2).min(MAX_INTERVAL),
            Outcome::Waiting => self.interval,
        };
    }

    /// Back to checking often, as after "Check now".
    pub fn reset(&mut self) {
        self.interval = MIN_INTERVAL;
    }
}

/// Whether either window's percentage moved. Only the percentages count:
/// a reset time moves along with a reset, which changes the percentage too.
pub fn usage_changed(previous: Option<&Usage>, next: &Usage) -> bool {
    let Some(previous) = previous else { return true };
    let percent = |w: &Option<super::api::Window>| w.as_ref().map(|w| w.percent);
    let moved = |a: Option<f64>, b: Option<f64>| match (a, b) {
        (Some(a), Some(b)) => (a - b).abs() > EPSILON,
        (None, None) => false,
        _ => true,
    };
    moved(percent(&previous.session), percent(&next.session))
        || moved(percent(&previous.week), percent(&next.week))
}

/// How long to wait before the next check: the backoff interval, or less if
/// a window resets before then.
pub fn next_delay(interval: Duration, now_secs: i64, usage: Option<&Usage>) -> Duration {
    let resets = usage
        .into_iter()
        .flat_map(|u| [&u.session, &u.week])
        .flatten()
        .filter_map(|w| w.resets_at);
    resets
        .filter(|&at| at > now_secs)
        .map(|at| Duration::from_secs((at - now_secs) as u64) + AFTER_RESET)
        .fold(interval, Duration::min)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::claude_usage::api::Window;

    fn usage(session: f64, week: f64) -> Usage {
        Usage {
            session: Some(Window { percent: session, resets_at: Some(10_000) }),
            week: Some(Window { percent: week, resets_at: Some(500_000) }),
        }
    }

    #[test]
    fn no_change_doubles_the_wait_up_to_the_cap() {
        let mut backoff = Backoff::default();
        let mut waits = vec![backoff.interval().as_secs()];
        for _ in 0..6 {
            backoff.record(Outcome::Unchanged);
            waits.push(backoff.interval().as_secs());
        }
        assert_eq!(waits, [60, 120, 240, 480, 900, 900, 900]);
    }

    #[test]
    fn a_change_or_check_now_goes_back_to_the_quickest() {
        let mut backoff = Backoff::default();
        backoff.record(Outcome::Unchanged);
        backoff.record(Outcome::Unchanged);
        backoff.record(Outcome::Changed);
        assert_eq!(backoff.interval(), MIN_INTERVAL);

        backoff.record(Outcome::Unchanged);
        backoff.reset();
        assert_eq!(backoff.interval(), MIN_INTERVAL);
    }

    #[test]
    fn waiting_keeps_the_wait_as_it_is() {
        let mut backoff = Backoff::default();
        backoff.record(Outcome::Unchanged);
        backoff.record(Outcome::Waiting);
        assert_eq!(backoff.interval().as_secs(), 120);
    }

    #[test]
    fn only_percentages_count_as_a_change() {
        assert!(usage_changed(None, &usage(1.0, 1.0)));
        assert!(!usage_changed(Some(&usage(10.8, 3.0)), &usage(10.8, 3.0)));
        assert!(!usage_changed(Some(&usage(10.8, 3.0)), &usage(10.81, 3.0)));
        assert!(usage_changed(Some(&usage(10.8, 3.0)), &usage(11.0, 3.0)));
        assert!(usage_changed(Some(&usage(10.8, 3.0)), &usage(10.8, 3.2)));

        let mut moved_reset = usage(10.8, 3.0);
        moved_reset.session.as_mut().unwrap().resets_at = Some(99_999);
        assert!(!usage_changed(Some(&usage(10.8, 3.0)), &moved_reset));

        assert!(usage_changed(Some(&usage(10.8, 3.0)), &Usage::default()));
    }

    #[test]
    fn a_reset_coming_up_shortens_the_wait() {
        let u = usage(5.0, 5.0); // session resets at 10_000
        assert_eq!(next_delay(MAX_INTERVAL, 9_800, Some(&u)), Duration::from_secs(230));
        assert_eq!(next_delay(MIN_INTERVAL, 9_800, Some(&u)), MIN_INTERVAL);
        // A reset already passed (not rolled over yet) is ignored.
        assert_eq!(next_delay(MAX_INTERVAL, 10_010, Some(&u)), MAX_INTERVAL);
        assert_eq!(next_delay(MAX_INTERVAL, 0, None), MAX_INTERVAL);
    }
}
