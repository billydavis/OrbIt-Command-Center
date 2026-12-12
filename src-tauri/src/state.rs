use std::sync::atomic::{AtomicBool, AtomicU64};
use std::sync::{Arc, Mutex};
use std::time::Instant;

use crate::claude_usage::ClaudeUsage;
use crate::device::{OrbitClient, ScreenSlot};
use crate::feeds::{Bindings, FeedRegistry, FeedServerStatus};

/// Shared app state. `device` is `None` until `connect_device` succeeds.
/// A `Mutex` is enough here — writes are infrequent (connect, apply,
/// settings changes) and always short-lived.
#[derive(Default)]
pub struct AppState {
    pub device: Mutex<Option<OrbitClient>>,

    /// Bumped by every `connect_device`/`disconnect_device` call, before it
    /// does anything slow. `ConnectionSettings` fires an automatic
    /// reconnect-to-last-used right after a scan with no lock against a
    /// manual connect to a *different* device landing while that's in
    /// flight — so two `connect_device` calls can genuinely race. Whichever
    /// started last (the highest generation) is the one actually asked for;
    /// `connect_device` checks this after its GET /screens and refuses to
    /// become `device`/`last_layout` if some other call has since started
    /// (mirrors the frontend's own `generation` guard in deviceStore.ts,
    /// which otherwise only protects what the UI *shows*, not which device
    /// further commands actually go to).
    pub connection_generation: AtomicU64,

    /// The last full or partial view of the device's 5-screen layout this
    /// app has seen. Read by the sysMonitor background loop (sysmonitor/
    /// loop.rs) to find which screens are currently `sysMonitor` without
    /// polling the device with an extra GET every tick — commands.rs keeps
    /// this in sync as a side effect of every successful device call.
    pub last_layout: Mutex<Option<Vec<ScreenSlot>>>,

    /// Held across every write to the device together with the
    /// `last_layout` update that follows it. Without it the sysMonitor loop
    /// can decide to push to a screen, have the user's Apply change that
    /// screen to something else, and then land its push anyway, putting
    /// sysMonitor back on the device and in `last_layout`, where it then
    /// stays. An async mutex because it's held across the request.
    pub device_writes: tokio::sync::Mutex<()>,

    /// Every feed the app knows about (feeds/registry.rs). An `Arc` because
    /// the ingest endpoint's router holds it too.
    pub feeds: Arc<FeedRegistry>,

    /// Which screen params follow which feeds (feeds/bindings.rs).
    pub bindings: Bindings,

    /// Whether the feed ingest endpoint came up, for the Feeds panel.
    pub feed_server: Mutex<FeedServerStatus>,

    /// The app's own Claude usage checks (claude_usage/mod.rs).
    pub claude_usage: ClaudeUsage,

    /// Windows only: the app has no taskbar button, just its tray icon (see
    /// tray::set_show_in_taskbar). Read by the window's event handler so
    /// minimizing sends the window to the tray too.
    pub tray_only: AtomicBool,

    /// When the tray flyout was last hidden. Pressing the tray icon while
    /// the flyout is open takes focus from it, which hides it, before the
    /// click itself arrives; tray::toggle_flyout reads this so that click
    /// doesn't open it straight back up.
    pub flyout_hidden_at: Mutex<Option<Instant>>,
}

impl AppState {
    /// Replaces the whole known layout — used after connect_device/
    /// get_screens, which return the complete 5-slot array.
    pub fn set_layout(&self, screens: Vec<ScreenSlot>) {
        *self.last_layout.lock().expect("layout mutex poisoned") = Some(screens);
    }

    /// Updates just one screen — used after apply_screen/refresh_ticker/
    /// countdown_action/apply_layout, which only report the screen(s) they
    /// touched. If the layout isn't known yet at all, this is a no-op: the
    /// loop simply stays idle until a full GET populates it.
    pub fn patch_layout_slot(&self, slot: ScreenSlot) {
        let mut guard = self.last_layout.lock().expect("layout mutex poisoned");
        if let Some(screens) = guard.as_mut() {
            match screens.iter_mut().find(|s| s.screen == slot.screen) {
                Some(existing) => *existing = slot,
                None => screens.push(slot),
            }
        }
    }
}
