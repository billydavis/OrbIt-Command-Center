import { useClockFacesStore } from "../../stores/clockFacesStore";
import { useDrawingLibrary, useDrawingsStore } from "../../stores/drawingsStore";
import { useRailStore } from "../../stores/railStore";
import { RailSection } from "../rail/RailSection";
import { DrawingView } from "./DrawingView";

// The rail's Drawings section: the drawings saved in this app for Custom
// screens, as round thumbnails that open the editor (where they're renamed
// and deleted too), and a button to start a new one. A screen gets its own
// copy of a drawing, so changing one here doesn't change a screen.
//
// The editor and the clock face builder share the space under the screens,
// so neither opens while the other is: closing it is the builder's own
// decision, with its own check for unsaved changes.
export function DrawingList() {
  useDrawingLibrary();
  const drawings = useDrawingsStore((s) => s.drawings);
  const editingId = useDrawingsStore((s) => (s.editor ? (s.editor.id ?? "new") : null));
  const openEditor = useDrawingsStore((s) => s.openEditor);
  const clockFaceOpen = useClockFacesStore((s) => s.editor !== null);
  const expand = useRailStore((s) => s.expand);
  const blocked = clockFaceOpen ? "Close the clock face builder first" : undefined;

  return (
    <RailSection
      id="drawings"
      title="Drawings"
      actions={
        <button
          type="button"
          className="icon-button rail-heading-icon"
          aria-label="New drawing"
          title={blocked ?? "New drawing"}
          disabled={clockFaceOpen}
          onClick={() => {
            expand("drawings");
            openEditor(null);
          }}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
      }
    >
      {drawings.length === 0 ? (
        <p className="field-hint">None yet. Draw text and shapes here, then put them on any Custom screen.</p>
      ) : (
        <div className="clock-face-list">
          {drawings.map((drawing) => (
            <button
              key={drawing.id}
              type="button"
              className="clock-face-list-item"
              aria-pressed={editingId === drawing.id}
              title={blocked ?? `Edit ${drawing.name}`}
              disabled={clockFaceOpen}
              onClick={() => openEditor(drawing.id)}
            >
              <DrawingView className="drawing-thumb" drawing={drawing.drawing} />
              <span>{drawing.name}</span>
            </button>
          ))}
        </div>
      )}
    </RailSection>
  );
}
