import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { ConnectionSettings } from "./components/settings/ConnectionSettings";
import { SettingsMenu } from "./components/settings/SettingsMenu";
import { WindowControls } from "./components/settings/WindowControls";
import { ScreenGrid } from "./components/designer/ScreenGrid";
import { ScreenEditor } from "./components/designer/ScreenEditor";
import { FeedsDrawer } from "./components/feeds/FeedsDrawer";
import { PictureCropper } from "./components/pictures/PictureCropper";
import { ClockFaceBuilder } from "./components/clockfaces/ClockFaceBuilder";
import { DrawingEditor } from "./components/drawings/DrawingEditor";
import { ProfileMenu } from "./components/shell/ProfileMenu";
import { SpaceTabs, type Space } from "./components/shell/SpaceTabs";
import { LibrarySpace } from "./components/library/LibrarySpace";
import { FeedsSpace } from "./components/feeds/FeedsSpace";
import { Shelf } from "./components/screens/Shelf";
import { OrbSpace } from "./components/spaces/OrbSpace";
import { StatusBar } from "./components/status/StatusBar";
import { Toast } from "./components/status/Toast";
import { ToastStack } from "./components/status/ToastStack";
import { useApplyLayout } from "./hooks/useApplyLayout";
import { useShowingPoll } from "./hooks/useShowingPoll";
import { useApplyTheme } from "./hooks/useApplyTheme";
import { useClockFaceDrafts } from "./hooks/useClockFaceDrafts";
import { controlBuilt } from "./lib/capabilities";
import { getScreens, setClaudeUsageCheck, setShowInTaskbar } from "./lib/tauriCommands";
import { IS_WINDOWS } from "./lib/platform";
import {
  describeOrbitError,
  type ClaudeUsageStatus,
  type Feed,
  type OrbitError,
  type ScreenSlot,
  type SystemInfo,
} from "./lib/types";
import { useLayoutDraftStore } from "./stores/layoutDraftStore";
import { isCurrentConnection, useDeviceStore } from "./stores/deviceStore";
import { useFeedsStore } from "./stores/feedsStore";
import { useClaudeUsageStore } from "./stores/claudeUsageStore";
import { useProfilesStore } from "./stores/profilesStore";
import { useClockFacesStore } from "./stores/clockFacesStore";
import { useDrawingLibrary, useDrawingsStore } from "./stores/drawingsStore";
import { useToastStore } from "./stores/toastStore";
import { useWindowStore } from "./stores/windowStore";
import "./App.css";
import "./styles/gallery.css";

const BACKGROUND_ERROR_AUTO_DISMISS_MS = 10_000;
const REBOOT_NOTICE_AUTO_DISMISS_MS = 10_000;

function App() {
  useApplyTheme();
  useClockFaceDrafts();

  const connectionStatus = useDeviceStore((s) => s.status);
  const host = useDeviceStore((s) => s.host);
  const deviceName = useDeviceStore((s) => s.system?.hostname ?? s.hostname);
  const disconnect = useDeviceStore((s) => s.disconnect);
  const markLost = useDeviceStore((s) => s.markLost);
  const setSystem = useDeviceStore((s) => s.setSystem);
  const setSystemUnsupported = useDeviceStore((s) => s.setSystemUnsupported);
  const setWidget = useDeviceStore((s) => s.setWidget);
  const refreshCapabilities = useDeviceStore((s) => s.refreshCapabilities);

  const showInTaskbar = useWindowStore((s) => s.showInTaskbar);
  useEffect(() => {
    void setShowInTaskbar(showInTaskbar);
  }, [showInTaskbar]);

  // The app's own Claude usage checks (src-tauri/src/claude_usage): the
  // setting is saved here, the checks run in Rust and report back by event.
  const claudeUsageCheck = useClaudeUsageStore((s) => s.checkEnabled);
  const refreshClaudeUsageStatus = useClaudeUsageStore((s) => s.refreshStatus);
  const setClaudeUsageStatus = useClaudeUsageStore((s) => s.setStatus);
  useEffect(() => {
    void setClaudeUsageCheck(claudeUsageCheck);
  }, [claudeUsageCheck]);
  useEffect(() => {
    void refreshClaudeUsageStatus();
    const unlisten = listen<ClaudeUsageStatus>("claude-usage://status", (event) =>
      setClaudeUsageStatus(event.payload),
    );
    return () => {
      unlisten.then((f) => f());
    };
  }, [refreshClaudeUsageStatus, setClaudeUsageStatus]);

  const [selected, setSelected] = useState<number | null>(null);
  const [feedsOpen, setFeedsOpen] = useState(false);
  const [space, setSpace] = useState<Space>("screens");
  // The wall labels name the drawing a Custom screen shows.
  useDrawingLibrary();
  const setActiveProfile = useProfilesStore((s) => s.setActive);
  const refreshFeeds = useFeedsStore((s) => s.refresh);
  const setFeeds = useFeedsStore((s) => s.setFeeds);
  const [refreshing, setRefreshing] = useState(false);
  const showToast = useToastStore((s) => s.show);
  const dismissToast = useToastStore((s) => s.dismiss);
  const layout = useApplyLayout();
  useShowingPoll();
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
    setSpace("screens");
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
  // The clock face builder, and its Library collection, only for firmware that
  // takes clock face files.
  const clockFacesSupported = useDeviceStore((s) => !!s.capabilities?.clockFaces);
  const clockFaceEditing = useClockFacesStore((s) => s.editor !== null);
  // Saved drawings, for firmware with the custom control.
  const drawingsSupported = useDeviceStore((s) => controlBuilt(s.capabilities, "custom"));
  const drawingEditing = useDrawingsStore((s) => s.editor !== null);
  const editing = (clockFacesSupported && clockFaceEditing) || (drawingsSupported && drawingEditing);
  // An editor opened for a screen (here, or handed over from the tray
  // flyout) puts that screen on the wall, so Back returns to it.
  const drawingScreen = useDrawingsStore((s) => s.editor?.forScreen ?? null);
  const clockFaceScreen = useClockFacesStore((s) => s.editor?.forScreen ?? null);
  const editorScreen = drawingScreen ?? clockFaceScreen;
  useEffect(() => {
    if (editorScreen === null) return;
    setSelected(editorScreen);
    setSpace("screens");
  }, [editorScreen]);

  // Coming back from an editor, the space settles back into place: the
  // editor's rise, played in reverse on what it covered.
  const [returning, setReturning] = useState(false);
  const wasEditing = useRef(editing);
  useEffect(() => {
    if (wasEditing.current && !editing) setReturning(true);
    wasEditing.current = editing;
  }, [editing]);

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
          {connected && (
            <div className="app-header-spaces" inert={editing || undefined}>
              <SpaceTabs value={space} onChange={setSpace} />
            </div>
          )}
        </div>
        <div className="app-header-actions">
          {connected && (
            <span className="topbar-device" title={host ?? undefined} data-tauri-drag-region>
              <span className="visually-hidden">Connected to </span>
              {(deviceName ?? host ?? "").replace(/\.local$/, "")}
            </span>
          )}
          {connected && <ProfileMenu onApplied={handleProfileApplied} />}
          {/* Up here rather than in a bar of its own: the one action that
              sends anything to the orb stays in the same place whether or
              not there's something to send, and says which it is. */}
          {connected &&
            (layout.dirtyCount > 0 ? (
              <div className="apply-controls">
                <button
                  type="button"
                  className="apply-controls-discard"
                  title="Discard every change not applied yet"
                  disabled={layout.applying}
                  onClick={layout.discard}
                >
                  Discard<span className="apply-word"> all</span>
                </button>
                <button
                  type="button"
                  className="apply-controls-apply"
                  disabled={layout.applying}
                  onClick={layout.apply}
                >
                  {layout.applying ? (
                    "Applying…"
                  ) : (
                    <>
                      Apply<span className="apply-word"> layout</span>
                      <span className="apply-count mono-num" aria-label={`, ${layout.dirtyCount} changed`}>
                        {layout.dirtyCount}
                      </span>
                    </>
                  )}
                </button>
              </div>
            ) : (
              <span className="apply-controls-idle" title="Orb matches what you see">
                <span className="state-mark" aria-hidden="true" />
                Orb matches what you see
              </span>
            ))}
          {IS_WINDOWS && <WindowControls />}
        </div>
      </header>

      <div className={`app-body ${connected ? "app-body-connected" : "app-body-centered"}`}>
        {!connected ? (
          <>
            <ConnectionSettings onConnected={handleConnected} />
            <button type="button" className="feeds-open-button" onClick={() => setFeedsOpen(true)}>
              Feeds
            </button>
          </>
        ) : (
          // A full-window editor (a drawing, a clock face) takes the whole
          // body while it's open, opened from a screen's settings or from
          // the Library; its Back is the way out, so the space tabs wait.
          // Otherwise the body is the space the tabs have picked.
          editing ? (
            <div className="editor-page">
              {clockFacesSupported && clockFaceEditing ? <ClockFaceBuilder /> : <DrawingEditor />}
            </div>
          ) : (
            <div
              className={`space${returning ? " space-returning" : ""}`}
              role="tabpanel"
              id={`space-${space}`}
              aria-labelledby={`space-tab-${space}`}
              onAnimationEnd={(e) => {
                if (e.target === e.currentTarget) setReturning(false);
              }}
            >
              {space === "screens" && (
                <div className="screens-space">
                  <div className="wall">
                    <ScreenGrid selected={selected} onSelect={setSelected} />
                  </div>
                  {selected !== null && <Shelf screen={selected} />}
                  {selected !== null && <ScreenEditor key={selected} screen={selected} />}
                </div>
              )}
              {space === "library" && (
                <LibrarySpace
                  onShowScreen={(n) => {
                    setSelected(n);
                    setSpace("screens");
                  }}
                />
              )}
              {space === "feeds" && (
                <FeedsSpace
                  onShowScreen={(n) => {
                    setSelected(n);
                    setSpace("screens");
                  }}
                />
              )}
              {space === "orb" && (
                <OrbSpace refreshing={refreshing} onRefresh={handleRefresh} onDisconnect={handleDisconnect} />
              )}
            </div>
          )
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
