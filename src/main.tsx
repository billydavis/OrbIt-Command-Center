import React from "react";
import ReactDOM from "react-dom/client";

// Dev builds opened in a plain browser get a pretend orb behind them (see
// dev/mockTauri.ts). Never in a production build, and never inside Tauri.
if (import.meta.env.DEV && !("__TAURI_INTERNALS__" in window)) {
  const { installTauriMock } = await import("./dev/mockTauri");
  installTauriMock();
}

// Everything else is imported after the mock is in place: the stores read
// what it seeds when they load, and the window's label comes from the
// Tauri runtime, which the mock stands in for in a browser.
const [
  { default: App },
  { Flyout },
  { ErrorBoundary },
  { FLYOUT_WINDOW, startWindowSync },
  { startEditorHandoff },
  { getCurrentWebviewWindow },
] = await Promise.all([
  import("./App"),
  import("./components/flyout/Flyout"),
  import("./components/shared/ErrorBoundary"),
  import("./lib/windowSync"),
  import("./lib/editorHandoff"),
  import("@tauri-apps/api/webviewWindow"),
]);

// One frontend, two windows: the main window shows the app, and the tray
// flyout (src-tauri/src/tray/mod.rs) shows its own compact layout of it.
const label = getCurrentWebviewWindow().label;
void startWindowSync(label);
startEditorHandoff(label);

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>{label === FLYOUT_WINDOW ? <Flyout /> : <App />}</ErrorBoundary>
  </React.StrictMode>,
);
