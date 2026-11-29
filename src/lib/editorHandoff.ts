import { emit, listen } from "@tauri-apps/api/event";
import { useClockFacesStore, type ClockFaceEditor } from "../stores/clockFacesStore";
import { useDrawingsStore, type DrawingEditor } from "../stores/drawingsStore";
import { useToastStore } from "../stores/toastStore";
import { showMainWindow } from "./tauriCommands";
import { FLYOUT_WINDOW } from "./windowSync";

// The drawing editor and the clock face builder only live in the main
// window: the tray flyout has no room for them. So an editor opened in the
// flyout (a Custom screen's "Edit…", a clock's "New clock face") is handed
// over: the flyout closes its own copy, brings the main window up, and the
// main window opens the same editor, on the same screen.

const HANDOFF_EVENT = "editor-handoff";

type Handoff = { kind: "drawing"; editor: DrawingEditor } | { kind: "clockFace"; editor: ClockFaceEditor };

export function startEditorHandoff(label: string): void {
  if (label === FLYOUT_WINDOW) {
    useDrawingsStore.subscribe((state, previous) => {
      if (state.editor && !previous.editor) {
        const editor = state.editor;
        state.closeEditor();
        void emit(HANDOFF_EVENT, { kind: "drawing", editor } satisfies Handoff);
        void showMainWindow();
      }
    });
    useClockFacesStore.subscribe((state, previous) => {
      if (state.editor && !previous.editor) {
        const editor = state.editor;
        state.closeEditor();
        void emit(HANDOFF_EVENT, { kind: "clockFace", editor } satisfies Handoff);
        void showMainWindow();
      }
    });
    return;
  }

  void listen<Handoff>(HANDOFF_EVENT, ({ payload }) => {
    // One editor at a time: one already open here keeps its place (and its
    // unsaved changes) rather than being replaced from the tray.
    const open = useDrawingsStore.getState().editor ? "drawing" : useClockFacesStore.getState().editor ? "clock face" : null;
    if (open) {
      useToastStore.getState().show({
        key: "editor-handoff",
        tone: "alert",
        title: `Finish the ${open} open here first`,
        detail: `The ${payload.kind === "drawing" ? "drawing" : "clock face"} you opened from the tray didn't open. Save or close this one, then open it again.`,
      });
      return;
    }
    if (payload.kind === "drawing") useDrawingsStore.setState({ editor: payload.editor });
    else useClockFacesStore.setState({ editor: payload.editor });
  });
}
