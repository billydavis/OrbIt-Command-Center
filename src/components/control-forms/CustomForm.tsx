import { useMemo, useState } from "react";
import { customParamsSchema } from "../../lib/controlSchemas";
import { drawingParams, hasUneditableParts, readDrawing, sameDrawing } from "../../lib/drawing";
import { useDrawingLibrary, useDrawingsStore, type LibraryDrawing } from "../../stores/drawingsStore";
import { DrawingView } from "../drawings/DrawingView";
import type { ControlFormProps } from "./types";

// A Custom screen shows a drawing: text and shapes the orb draws itself.
// Its settings show the screen's drawing, open the drawing editor on it (or
// on a new one), and offer the drawings saved in the app. Picking a saved
// one copies it onto the screen, so changing the saved one later doesn't
// change the screen. The raw params stay reachable as JSON, under Advanced,
// for anything the editor doesn't draw (plain text, the label, images).
export function CustomForm({ screen, initialParams, onChange }: ControlFormProps) {
  useDrawingLibrary();
  const drawings = useDrawingsStore((s) => s.drawings);
  const openEditor = useDrawingsStore((s) => s.openEditor);

  const [params, setParams] = useState(initialParams);
  const [text, setText] = useState(() => JSON.stringify(initialParams, null, 2));
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [advanced, setAdvanced] = useState(false);

  const drawing = useMemo(() => readDrawing(params), [params]);
  const match: LibraryDrawing | undefined = drawings.find((d) => sameDrawing(d.drawing, drawing));
  const uneditable = hasUneditableParts(params);

  function use(next: Record<string, unknown>) {
    setParams(next);
    setText(JSON.stringify(next, null, 2));
    setJsonError(null);
    onChange(next);
  }

  function handleJson(value: string) {
    setText(value);
    try {
      const parsed = customParamsSchema.parse(JSON.parse(value));
      setJsonError(null);
      setParams(parsed);
      onChange(parsed);
    } catch {
      setJsonError("Not valid JSON — edits won't be applied until this is fixed.");
    }
  }

  return (
    <div className="control-form">
      <div className="field">
        <span>This screen's drawing</span>
        <div className="custom-drawing-current">
          <DrawingView className="custom-drawing-thumb" drawing={drawing} />
          <div className="custom-drawing-actions">
            <p className="field-hint">
              {match
                ? `A copy of '${match.name}'.`
                : drawing.shapes.length === 0
                  ? uneditable
                    ? "Text written as JSON."
                    : "Nothing drawn yet."
                  : `${drawing.shapes.length === 1 ? "1 shape" : `${drawing.shapes.length} shapes`}, not saved in the app.`}
            </p>
            <div className="button-row">
              <button
                type="button"
                disabled={drawing.shapes.length === 0 && !match}
                onClick={() => openEditor(match?.id ?? null, { screen, drawing })}
              >
                Edit…
              </button>
              <button type="button" onClick={() => openEditor(null, { screen })}>
                New drawing…
              </button>
            </div>
          </div>
        </div>
        {uneditable && (
          <p className="field-hint">
            Part of it is only in the JSON (plain text, a label or an image), which the editor doesn't show and won't keep.
          </p>
        )}
      </div>

      <div className="field">
        <span>Use a saved drawing</span>
        {drawings.length === 0 ? (
          <p className="field-hint">None saved yet. Make one with New drawing, or from Drawings in the rail.</p>
        ) : (
          <div className="clock-face-list" role="radiogroup" aria-label="Saved drawings">
            {drawings.map((d) => (
              <button
                key={d.id}
                type="button"
                role="radio"
                className="clock-face-list-item"
                aria-checked={match?.id === d.id}
                title={d.name}
                onClick={() => use(drawingParams(d.drawing))}
              >
                <DrawingView className="drawing-thumb" drawing={d.drawing} />
                <span>{d.name}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="field">
        <button type="button" className="custom-advanced-toggle" aria-expanded={advanced} onClick={() => setAdvanced((a) => !a)}>
          {advanced ? "Hide the JSON" : "Advanced: edit as JSON"}
        </button>
        {advanced && (
          <>
            <textarea
              id={`custom-json-${screen}`}
              aria-label="Params (raw JSON)"
              className="json-editor"
              rows={10}
              value={text}
              onChange={(e) => handleJson(e.currentTarget.value)}
              spellCheck={false}
            />
            {jsonError && <p className="field-error">{jsonError}</p>}
            <p className="field-hint">
              e.g. {`{ "data": "Hi" }`} for centred text, or a list of shapes as the editor makes them.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
