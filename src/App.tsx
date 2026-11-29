import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { ConnectionSettings } from "./components/settings/ConnectionSettings";
import { SettingsMenu } from "./components/settings/SettingsMenu";
import { WindowControls } from "./components/settings/WindowControls";
import { ScreenGrid } from "./components/designer/ScreenGrid";
import { ScreenEditor } from "./components/designer/ScreenEditor";
import { ProfileList } from "./components/profiles/ProfileList";
import { FeedsDrawer } from "./components/feeds/FeedsDrawer";
import { PictureCropper } from "./components/pictures/PictureCropper";
import { FeedsPanel } from "./components/feeds/FeedsPanel";
import { OrbButtons } from "./components/device/OrbButtons";
import { ClockFaceBuilder } from "./components/clockfaces/ClockFaceBuilder";
import { PictureList } from "./components/pictures/PictureList";
import { ClockFaceList } from "./components/clockfaces/ClockFaceList";
import { DrawingEditor } from "./components/drawings/DrawingEditor";
import { DrawingList } from "./components/drawings/DrawingList";
import { RailSection } from "./components/rail/RailSection";
import { StatusBar } from "./components/status/StatusBar";
import { Toast } from "./components/status/Toast";
import { ToastStack } from "./components/status/ToastStack";
import { useApplyLayout } from "./hooks/useApplyLayout";
import { useApplyTheme } from "./hooks/useApplyTheme";
import { useClockFaceDrafts } from "./hooks/useClockFaceDrafts";
import { controlBuilt, hasButtons } from "./lib/capabilities";
import { getScreens, setShowInTaskbar } from "./lib/tauriCommands";
import { IS_WINDOWS } from "./lib/platform";
import {
  describeOrbitError,
  type Feed,
  type OrbitError,
  type ScreenSlot,
  type SystemInfo,
} from "./lib/types";
import { useLayoutDraftStore } from "./stores/layoutDraftStore";
import { isCurrentConnection, useDeviceStore } from "./stores/deviceStore";
import { useFeedsStore } from "./stores/feedsStore";
import { useProfilesStore } from "./stores/profilesStore";
import { useClockFacesStore } from "./stores/clockFacesStore";
import { useDrawingsStore } from "./stores/drawingsStore";
import { useToastStore } from "./stores/toastStore";
import { useWindowStore } from "./stores/windowStore";
import "./App.css";

const BACKGROUND_ERROR_AUTO_DISMISS_MS = 10_000;
const REBOOT_NOTICE_AUTO_DISMISS_MS = 10_000;

function App() {
  useApplyTheme();
  useClockFaceDrafts();

  const host = useDeviceStore((s) => s.host);
  const connectionStatus = useDeviceStore((s) => s.status);
  const disconnect = useDeviceStore((s) => s.disconnect);
  const markLost = useDeviceStore((s) => s.markLost);
  const system = useDeviceStore((s) => s.system);
  const setSystem = useDeviceStore((s) => s.setSystem);
  const setSystemUnsupported = useDeviceStore((s) => s.setSystemUnsupported);
  const setWidget = useDeviceStore((s) => s.setWidget);
  const refreshCapabilities = useDeviceStore((s) => s.refreshCapabilities);

  const showInTaskbar = useWindowStore((s) => s.showInTaskbar);
  useEffect(() => {
    void setShowInTaskbar(showInTaskbar);
  }, [showInTaskbar]);

  const [selected, setSelected] = useState<number | null>(null);
  const [feedsOpen, setFeedsOpen] = useState(false);
  const setActiveProfile = useProfilesStore((s) => s.setActive);
  const refreshFeeds = useFeedsStore((s) => s.refresh);
  const setFeeds = useFeedsStore((s) => s.setFeeds);
  const [refreshing, setRefreshing] = useState(false);
  const showToast = useToastStore((s) => s.show);
  const dismissToast = useToastStore((s) => s.dismiss);
  const layout = useApplyLayout();
  const [backgroundError, setBackgroundError] = useState<string | null>(null);
  const [rebootNotice, setRebootNotice] = useState(false);

  // sysmonitor/task.rs and feeds/pusher.rs emit "device-error" when the
  // device rejects a background push — surfaced here since it happens
  // outside any user-initiated command and wouldn't otherwise be visible.
  // heartbeat.rs emits "device://lost" once the device has stopped answering
  // for long enough to count as gone, which drops the app back to the
  // connect screen. Only the heartbeat decides that: the device is often
  // just busy, and one request it didn't answer says nothing more.
  useEffect(() => {
    const unlistenError = listen<OrbitError>("device-error", (event) =>
      setBackgroundError(describeOrbitError(event.payload)),
    );
    const unlistenLost = listen<OrbitError>("device://lost", (event) =>
      markLost(describeOrbitError(event.payload)),
    );
    return () => {
      unlistenError.then((f) => f());
      unlistenLost.then((f) => f());
    };
  }, [markLost]);

  // heartbeat.rs: live device status, and a restart that was quick enough
  // that the heartbeat never saw the device go missing. The layout itself
  // mostly survives (the device restores it from flash), but countdown slots
  // aren't persisted — so offer a Refresh rather than resyncing
  // automatically, which would throw away any unsaved drafts.
  useEffect(() => {
    const unlistenSystem = listen<SystemInfo>("device://system", (event) => setSystem(event.payload));
    const unlistenUnsupported = listen("device://system-unsupported", () => setSystemUnsupported());
    const unlistenRebooted = listen<SystemInfo>("device://rebooted", () => {
      setRebootNotice(true);
      // It comes back up on its first widget, whatever it was showing.
      setWidget(null);
      // And possibly as a different build, with other controls in it.
      void refreshCapabilities();
    });
    return () => {
      unlistenSystem.then((f) => f());
      unlistenUnsupported.then((f) => f());
      unlistenRebooted.then((f) => f());
    };
  }, [setSystem, setSystemUnsupported, setWidget, refreshCapabilities]);

  // Feeds exist whether or not a device is connected (the sysMonitor
  // readings, anything another app pushes), so they're loaded once here and
  // kept current from feeds/pusher.rs's change event rather than per form.
  useEffect(() => {
    void refreshFeeds();
    const unlisten = listen<Feed[]>("feeds://changed", (event) => setFeeds(event.payload));
    return () => {
      unlisten.then((f) => f());
    };
  }, [refreshFeeds, setFeeds]);

  useEffect(() => {
    if (!rebootNotice) return;
    const timer = setTimeout(() => setRebootNotice(false), REBOOT_NOTICE_AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [rebootNotice]);

  useEffect(() => {
    if (!backgroundError) return;
    const timer = setTimeout(() => setBackgroundError(null), BACKGROUND_ERROR_AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [backgroundError]);

  const draft = useLayoutDraftStore((s) => s.draft);
  const isDirty = useLayoutDraftStore((s) => s.isDirty);
  const syncFromDevice = useLayoutDraftStore((s) => s.syncFromDevice);

  function handleConnected(screens: ScreenSlot[]) {
    syncFromDevice(screens);
    setSelected(0);
  }

  async function handleRefresh() {
    setRefreshing(true);
    dismissToast("refresh");
    // See useApplyLayout.ts: the user can switch devices while this is in
    // flight, and its answer must not land on whatever's connected by the
    // time it comes back.
    const generation = useDeviceStore.getState().generation;
    try {
      const screens = await getScreens();
      if (!isCurrentConnection(generation)) return;
      syncFromDevice(screens);
    } catch (err) {
      if (!isCurrentConnection(generation)) return;
      showToast({
        key: "refresh",
        tone: "alert",
        title: "Couldn't read the layout from the orb",
        detail: describeOrbitError(err),
      });
    } finally {
      setRefreshing(false);
    }
  }

  async function handleDisconnect() {
    await disconnect();
    setSelected(null);
  }

  // Profiles can omit screens (countdown is never saved into one, see
  // SaveProfileDialog), so apply_profile's response only covers the screens
  // it actually touched — re-fetching the full layout here, rather than
  // feeding that partial list straight into syncFromDevice, avoids treating
  // an omitted screen as freshly "blank" when the device left it untouched.
  async function handleProfileApplied() {
    await handleRefresh();
  }

  const connected = connectionStatus === "connected";
  // The clock face builder, and its rail section, only for firmware that
  // takes clock face files.
  const clockFacesSupported = useDeviceStore((s) => !!s.capabilities?.clockFaces);
  const clockFaceEditing = useClockFacesStore((s) => s.editor !== null);
  // The picture library, only for firmware with the picture control.
  const picturesSupported = useDeviceStore((s) => controlBuilt(s.capabilities, "picture"));
  // Saved drawings, for firmware with the custom control.
  const drawingsSupported = useDeviceStore((s) => controlBuilt(s.capabilities, "custom"));
  const drawingEditing = useDrawingsStore((s) => s.editor !== null);

  // A profile stays highlighted until the layout is changed away from it,
  // or the orb is gone. Keyed on the draft itself, not just on being
  // dirty, so an edit made while other changes are still unapplied counts
  // too (a profile updated from a layout with unapplied changes is
  // highlighted, and the next edit should still drop it); a draft that
  // changed without becoming dirty (a resync from the orb) doesn't.
  const anyDirty = connected && [0, 1, 2, 3, 4].some((i) => isDirty(i));
  const draftAtHighlight = useRef(draft);
  const activeProfileId = useProfilesStore((s) => s.activeId);
  useEffect(() => {
    draftAtHighlight.current = useLayoutDraftStore.getState().draft;
  }, [activeProfileId]);
  useEffect(() => {
    if (!connected) setActiveProfile(null);
    else if (anyDirty && draft !== draftAtHighlight.current) setActiveProfile(null);
  }, [draft, anyDirty, connected, setActiveProfile]);

  // Notices about what just happened (a failed background push, an apply
  // result, a restarted orb). They float over the top-right corner of
  // whichever layout is up, under the Apply button, instead of taking a
  // row of it — so one arriving or leaving doesn't move what's beneath.
  // These are the ones this component keeps; the rest of the app adds its
  // own through the toast store.
  const toasts = (
    <ToastStack>
      {layout.error && (
        <Toast tone="alert" title="Couldn't apply the layout" onDismiss={layout.dismissError}>
          {layout.error}
        </Toast>
      )}

      {layout.warning && (
        <Toast tone="alert" title={layout.warning.title} onDismiss={layout.dismissWarning}>
          {layout.warning.detail}
        </Toast>
      )}

      {backgroundError && (
        <Toast tone="alert" title="A background push failed" onDismiss={() => setBackgroundError(null)}>
          {backgroundError}
        </Toast>
      )}

      {layout.successMessage && (
        <Toast tone="ok" title={layout.successMessage} onDismiss={layout.dismissSuccess} />
      )}

      {rebootNotice && connected && (
        <Toast
          tone="ok"
          title="The orb restarted"
          action={{
            label: "Refresh",
            onClick: () => {
              setRebootNotice(false);
              void handleRefresh();
            },
          }}
          onDismiss={() => setRebootNotice(false)}
        >
          It restored its saved layout. Countdowns aren't saved, so any were cleared.
        </Toast>
      )}
    </ToastStack>
  );

  return (
    <main className={`app-shell${connected ? " has-status-bar" : ""}`}>
      {/* On Windows this is also the window's title bar (the native one
          is off there): dragging any part of it that isn't a control moves
          the window. The attribute only counts on the element actually
          under the pointer, hence one on each of the non-interactive
          pieces. It does nothing where the native title bar is on. */}
      <header className={`app-header${IS_WINDOWS ? " app-header-titlebar" : ""}`} data-tauri-drag-region>
        <div className="app-header-title" data-tauri-drag-region>
          <SettingsMenu
            connected={connected}
            refreshing={refreshing}
            onRefresh={handleRefresh}
            onDisconnect={handleDisconnect}
          />
          <h1 data-tauri-drag-region>OrbIt Command Center</h1>
          {connected && host && (
            <span className="connection-status" data-tauri-drag-region>
              <span className="connected-status-dot" aria-hidden="true" />
              Connected to <strong className="mono-num">{host}</strong>
            </span>
          )}
        </div>
        <div className="app-header-actions">
          {/* Up here rather than in a bar of its own: the one action that
              sends anything to the orb stays in the same place whether or
              not there's something to send, and says which it is. */}
          {connected &&
            (layout.dirtyCount > 0 ? (
              <div className="apply-controls">
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Discard changes"
                  title="Discard changes"
                  disabled={layout.applying}
                  onClick={layout.discard}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <polyline points="1 4 1 10 7 10" />
                    <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="apply-controls-apply"
                  disabled={layout.applying}
                  onClick={layout.apply}
                >
                  {layout.applying ? "Applying…" : `Apply Layout (${layout.dirtyCount})`}
                </button>
              </div>
            ) : (
              <span className="apply-controls-idle">Orb matches what you see</span>
            ))}
          {IS_WINDOWS && <WindowControls />}
        </div>
      </header>

      <div className={`app-body ${connected ? "app-body-workbench" : "app-body-centered"}`}>
        {!connected ? (
          <>
            <ConnectionSettings onConnected={handleConnected} />
            <button type="button" className="feeds-open-button" onClick={() => setFeedsOpen(true)}>
              Feeds
            </button>
          </>
        ) : (
          // The workbench: profiles and feeds stay in view in a full-height
          // rail beside the screens, rather than behind drawers. The rail
          // and the main column scroll separately.
          <div className="workbench">
            <aside className="rail">
              {hasButtons(system) && (
                <RailSection id="orb" title="Orb">
                  <OrbButtons />
                </RailSection>
              )}
              <ProfileList onApplied={handleProfileApplied} />
              {clockFacesSupported && <ClockFaceList />}
              {picturesSupported && <PictureList />}
              {drawingsSupported && <DrawingList />}
              <RailSection
                id="feeds"
                title="Feeds"
                actions={
                  <button type="button" className="rail-heading-action" onClick={() => setFeedsOpen(true)}>
                    Details
                  </button>
                }
              >
                <FeedsPanel screen={selected} />
              </RailSection>
            </aside>

            <div className="workbench-main">
              <ScreenGrid selected={selected} onSelect={setSelected} />

              {/* The clock face builder or the drawing editor takes the screen
                  editor's place while it's open; the screens stay in view
                  above it. Only one is open at a time. */}
              {clockFacesSupported && clockFaceEditing ? (
                <ClockFaceBuilder />
              ) : drawingsSupported && drawingEditing ? (
                <DrawingEditor />
              ) : (
                selected !== null && <ScreenEditor screen={selected} />
              )}
            </div>
          </div>
        )}
      </div>

      <FeedsDrawer open={feedsOpen} onClose={() => setFeedsOpen(false)} />
      <PictureCropper />

      {toasts}

      {connected && <StatusBar />}
    </main>
  );
}

export default App;
