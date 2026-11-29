import { useEffect, useState } from "react";
import { useDrawingLibrary, useDrawingsStore, type LibraryDrawing } from "../../stores/drawingsStore";
import { RailSection } from "../rail/RailSection";
import { DrawingView } from "./DrawingView";

// The rail's Drawings section: the drawings saved in this app for Custom
// screens, as round thumbnails. Picking one shows its details, to rename or
// delete it. A screen gets its own copy of a drawing, so neither changes
// what's already on a screen.
export function DrawingList() {
  useDrawingLibrary();
  const drawings = useDrawingsStore((s) => s.drawings);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = drawings.find((d) => d.id === openId) ?? null;

  return (
    <RailSection id="drawings" title="Drawings">
      {drawings.length === 0 ? (
        <p className="field-hint">None yet. Draw text and shapes here, then put them on any Custom screen.</p>
      ) : (
        <>
          <div className="clock-face-list">
            {drawings.map((drawing) => (
              <button
                key={drawing.id}
                type="button"
                className="clock-face-list-item"
                aria-pressed={openId === drawing.id}
                title={drawing.name}
                onClick={() => setOpenId(openId === drawing.id ? null : drawing.id)}
              >
                <DrawingView className="drawing-thumb" drawing={drawing.drawing} />
                <span>{drawing.name}</span>
              </button>
            ))}
          </div>
          {open && <DrawingDetails key={open.id} drawing={open} onDeleted={() => setOpenId(null)} />}
        </>
      )}
    </RailSection>
  );
}

function describe(drawing: LibraryDrawing): string {
  const n = drawing.drawing.shapes.length;
  return n === 0 ? "Empty" : n === 1 ? "1 shape" : `${n} shapes`;
}

function DrawingDetails({ drawing, onDeleted }: { drawing: LibraryDrawing; onDeleted: () => void }) {
  const rename = useDrawingsStore((s) => s.rename);
  const remove = useDrawingsStore((s) => s.remove);
  const [name, setName] = useState(drawing.name);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A second click within a moment of the first could be a double click,
  // not a decision, so the confirm waits a beat before it takes one.
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!confirming) return;
    setArmed(false);
    const timer = setTimeout(() => setArmed(true), 400);
    return () => clearTimeout(timer);
  }, [confirming]);

  async function saveName() {
    const trimmed = name.trim();
    if (!trimmed || trimmed === drawing.name) {
      setName(drawing.name);
      return;
    }
    try {
      await rename(drawing.id, trimmed);
      setError(null);
    } catch (err) {
      setError(String(err));
    }
  }

  async function handleDelete() {
    try {
      await remove(drawing.id);
      onDeleted();
    } catch (err) {
      setError(String(err));
      setConfirming(false);
    }
  }

  return (
    <div className="picture-details">
      <label className="field">
        Name
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => void saveName()}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") setName(drawing.name);
          }}
        />
      </label>
      <p className="field-hint">{describe(drawing)}</p>
      {confirming ? (
        <div className="button-row">
          <button type="button" className="destructive" disabled={!armed} onClick={() => void handleDelete()}>
            Delete from the app
          </button>
          <button type="button" onClick={() => setConfirming(false)}>
            Keep
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirming(true)}>
          Delete…
        </button>
      )}
      {confirming && <p className="field-hint">Screens already showing it keep their own copy.</p>}
      {error && <p className="field-error">{error}</p>}
    </div>
  );
}
