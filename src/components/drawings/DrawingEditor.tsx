import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import {
  DRAWING_COLORS,
  MAX_SHAPES,
  SCREEN_SIZE,
  cssColor,
  describeShape,
  drawingParams,
  moveShape,
  newShape,
  shapeBounds,
  textAnchoring,
  type Drawing,
  type DrawingColor,
  type Shape,
  type TextShape,
} from "../../lib/drawing";
import { describeProfileError } from "../../lib/types";
import { useDrawingsStore } from "../../stores/drawingsStore";
import { useLayoutDraftStore } from "../../stores/layoutDraftStore";
import { ShapeView } from "./DrawingView";

// The drawing editor, for Custom screens. It takes the place of the screen
// editor while it's open, like the clock face builder: the orb's round
// screen, large, beside the choices. Shapes are added from the tools, then
// dragged into place on the screen or set exactly in the fields. Saving
// keeps the drawing in the app; a screen gets a copy when it's picked.

const COLOR_LABELS: Record<DrawingColor, string> = {
  black: "Black",
  navy: "Navy",
  darkgreen: "Dark green",
  darkcyan: "Dark cyan",
  maroon: "Maroon",
  purple: "Purple",
  olive: "Olive",
  lightgrey: "Light grey",
  darkgrey: "Dark grey",
  blue: "Blue",
  green: "Green",
  cyan: "Cyan",
  red: "Red",
  magenta: "Magenta",
  yellow: "Yellow",
  white: "White",
  orange: "Orange",
  greenyellow: "Green yellow",
  pink: "Pink",
  brown: "Brown",
  gold: "Gold",
  silver: "Silver",
  skyblue: "Sky blue",
};
const COLOR_NAMES = Object.keys(DRAWING_COLORS) as DrawingColor[];

/** The orb's built-in fonts, by what they're good for. */
const FONTS: { font: number; label: string; digitsOnly?: boolean }[] = [
  { font: 1, label: "Tiny" },
  { font: 2, label: "Plain" },
  { font: 4, label: "Bold" },
  { font: 6, label: "Digits", digitsOnly: true },
  { font: 7, label: "7-segment", digitsOnly: true },
  { font: 8, label: "Big digits", digitsOnly: true },
];

const TOOLS: { type: "text" | "rectangle" | "circle"; label: string; icon: string }[] = [
  { type: "text", label: "Text", icon: "M5 6h14M12 6v13" },
  { type: "rectangle", label: "Rectangle", icon: "M4 6h16v12H4z" },
  { type: "circle", label: "Circle", icon: "M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16" },
];

type Drag = {
  /** Counts drags, so each one is a single step to undo. */
  id: number;
  index: number;
  mode: "move" | "resize";
  startX: number;
  startY: number;
  original: Shape;
};

/** How many steps back undo goes. */
const UNDO_LIMIT = 100;
/** Changes with the same key this close together undo as one (typing, nudging). */
const COALESCE_MS = 1000;

/**
 * Undo and redo for the drawing being edited: the drawings before and after
 * this one. A change made with a `key` folds into the step before it when
 * that had the same key, so typing a word or dragging a shape across the
 * screen undoes in one go rather than a letter or a pixel at a time. The
 * name isn't part of it, and it starts afresh each time the editor opens.
 */
function useUndo(drawing: Drawing, apply: (d: Drawing) => void) {
  const past = useRef<Drawing[]>([]);
  const future = useRef<Drawing[]>([]);
  const last = useRef<{ key: string; at: number } | null>(null);
  const [, rerender] = useState(0);

  function commit(next: Drawing, key?: string) {
    const now = Date.now();
    const l = last.current;
    // A drag folds however slowly it goes; anything else only while it's quick.
    const folds = !!key && l?.key === key && (key.startsWith("drag-") || now - l.at < COALESCE_MS);
    if (!folds) {
      past.current = [...past.current, drawing].slice(-UNDO_LIMIT);
      future.current = [];
    }
    last.current = key ? { key, at: now } : null;
    apply(next);
    rerender((n) => n + 1);
  }

  function step(from: typeof past, to: typeof future) {
    const target = from.current[from.current.length - 1];
    if (!target) return;
    from.current = from.current.slice(0, -1);
    to.current = [...to.current, drawing];
    last.current = null;
    apply(target);
    rerender((n) => n + 1);
  }

  return {
    commit,
    undo: () => step(past, future),
    redo: () => step(future, past),
    canUndo: past.current.length > 0,
    canRedo: future.current.length > 0,
  };
}

export function DrawingEditor() {
  const editor = useDrawingsStore((s) => s.editor)!;
  const editEditor = useDrawingsStore((s) => s.editEditor);
  const closeEditor = useDrawingsStore((s) => s.closeEditor);
  const save = useDrawingsStore((s) => s.save);
  const update = useDrawingsStore((s) => s.update);
  const remove = useDrawingsStore((s) => s.remove);
  const original = useDrawingsStore((s) => s.drawings.find((d) => d.id === editor.id));
  const replaceDraftSlot = useLayoutDraftStore((s) => s.replaceDraftSlot);
  const screenInput = useLayoutDraftStore((s) => (editor.forScreen !== null ? s.draft[editor.forScreen] : undefined));
  // Opened from a Custom screen's settings: saving puts it on that screen.
  const forScreen = editor.forScreen !== null && screenInput?.control === "custom" ? editor.forScreen : null;

  const { drawing, name } = editor;
  const { shapes } = drawing;
  const [selected, setSelected] = useState<number | null>(null);
  const [zoom, setZoom] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"delete" | "discard" | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const dragCount = useRef(0);
  const sectionRef = useRef<HTMLElement>(null);
  const history = useUndo(drawing, (d) => {
    editEditor({ drawing: d });
    setConfirm((c) => (c === "discard" ? null : c));
    // A shape picked before an undo may not be there any more.
    setSelected((sel) => (sel !== null && sel < d.shapes.length ? sel : null));
  });

  // Ctrl+Z undoes, Ctrl+Y or Ctrl+Shift+Z redoes (Cmd on a Mac), anywhere
  // in the editor, or with nothing focused. The Name field keeps its own.
  useEffect(() => {
    function onKey(e: globalThis.KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k !== "z" && k !== "y") return;
      const target = e.target as HTMLElement | null;
      const inEditor = !!target && !!sectionRef.current?.contains(target);
      if (!inEditor && target !== document.body) return;
      if (target?.dataset.ownUndo !== undefined) return;
      e.preventDefault();
      if (k === "y" || e.shiftKey) history.redo();
      else history.undo();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const clipId = useId();

  const current = selected !== null ? shapes[selected] : undefined;
  const displaySize = zoom ? SCREEN_SIZE * 2 : SCREEN_SIZE;
  // Handles and outlines stay the same size on screen at either zoom.
  const px = SCREEN_SIZE / displaySize;

  // Opened from a screen, the start is that screen's drawing; otherwise
  // it's the saved one, or a blank screen.
  const [start] = useState(() => JSON.stringify(drawingParams(drawing)));
  const changed = (original ? original.name !== name : name.trim() !== "") || JSON.stringify(drawingParams(drawing)) !== start;

  function setShapes(next: Shape[], key?: string) {
    history.commit({ ...drawing, shapes: next }, key);
  }

  function setShape(index: number, shape: Shape, key?: string) {
    setShapes(shapes.map((s, i) => (i === index ? shape : s)), key);
  }

  function addShape(type: (typeof TOOLS)[number]["type"]) {
    if (shapes.length >= MAX_SHAPES) return;
    setShapes([...shapes, newShape(type)]);
    setSelected(shapes.length);
  }

  function removeShape(index: number) {
    setShapes(shapes.filter((_, i) => i !== index));
    setSelected(null);
  }

  // Where a pointer is, in the screen's own 240x240 pixels.
  function pointerAt(e: PointerEvent): { x: number; y: number } {
    const rect = svgRef.current!.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * SCREEN_SIZE,
      y: ((e.clientY - rect.top) / rect.height) * SCREEN_SIZE,
    };
  }

  function startDrag(e: PointerEvent, index: number, mode: Drag["mode"]) {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    svgRef.current?.focus();
    const at = pointerAt(e);
    drag.current = { id: ++dragCount.current, index, mode, startX: at.x, startY: at.y, original: shapes[index] };
    svgRef.current?.setPointerCapture(e.pointerId);
    setSelected(index);
  }

  function handlePointerMove(e: PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const at = pointerAt(e);
    const dx = Math.round(at.x - d.startX);
    const dy = Math.round(at.y - d.startY);
    const o = d.original;
    const key = `drag-${d.id}`;
    if (d.mode === "move") {
      // A click that hasn't moved yet isn't a change to undo.
      if (dx === 0 && dy === 0 && shapes[d.index] === o) return;
      setShape(d.index, moveShape(o, dx, dy), key);
    } else if (o.type === "rectangle") {
      setShape(d.index, { ...o, width: Math.max(1, o.width + dx), height: Math.max(1, o.height + dy) }, key);
    } else if (o.type === "circle") {
      setShape(d.index, { ...o, radius: Math.max(1, Math.round(Math.hypot(at.x - o.x, at.y - o.y))) }, key);
    }
  }

  function endDrag(e: PointerEvent) {
    if (!drag.current) return;
    drag.current = null;
    svgRef.current?.releasePointerCapture(e.pointerId);
  }

  // On the screen: arrows nudge the picked shape (Shift for 10 pixels),
  // Delete removes it, Escape lets go of it.
  function handleKeyDown(e: KeyboardEvent) {
    if (selected === null || !current) return;
    const step = e.shiftKey ? 10 : 1;
    const nudges: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    if (e.key in nudges) {
      e.preventDefault();
      const [dx, dy] = nudges[e.key];
      setShape(selected, moveShape(current, dx, dy), `nudge-${selected}`);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      removeShape(selected);
    } else if (e.key === "Escape") {
      setSelected(null);
    }
  }

  async function handleSave(asNew = false) {
    setBusy(true);
    setError(null);
    try {
      const finalName = name.trim() || "Untitled drawing";
      const saved = editor.id && !asNew ? await update(editor.id, finalName, drawing) : await save(finalName, drawing);
      // The screen gets its own copy, sent on the next Apply.
      if (forScreen !== null && screenInput) {
        replaceDraftSlot(forScreen, { ...screenInput, params: drawingParams(saved.drawing) });
      }
      closeEditor();
    } catch (err) {
      setError(describeProfileError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!editor.id) return;
    setBusy(true);
    try {
      await remove(editor.id);
      closeEditor();
    } catch (err) {
      setError(describeProfileError(err));
      setBusy(false);
    }
  }

  function handleClose() {
    if (changed && confirm !== "discard") setConfirm("discard");
    else closeEditor();
  }

  const half = SCREEN_SIZE / 2;
  const box = current ? shapeBounds(current) : null;
  const handle =
    current?.type === "rectangle"
      ? { x: current.x + current.width, y: current.y + current.height, cursor: "nwse-resize" }
      : current?.type === "circle"
        ? { x: current.x + current.radius, y: current.y, cursor: "ew-resize" }
        : null;

  return (
    <section ref={sectionRef} className="clock-face-builder" aria-labelledby="drawing-editor-title">
      <div className="screen-editor-header">
        <h3 id="drawing-editor-title">
          {editor.id ? `Edit ${original?.name ?? "drawing"}` : "New drawing"}
          {forScreen !== null && ` for screen ${forScreen + 1}`}
        </h3>
        <button type="button" className="screen-editor-discard" onClick={handleClose}>
          {confirm === "discard" ? "Discard changes" : "Close"}
        </button>
      </div>

      <div className="clock-face-builder-body">
        <div className="clock-face-builder-preview">
          <div className="drawing-bezel" style={{ width: displaySize + 12, height: displaySize + 12 }}>
            <svg
              ref={svgRef}
              className="drawing-canvas"
              viewBox={`0 0 ${SCREEN_SIZE} ${SCREEN_SIZE}`}
              width={displaySize}
              height={displaySize}
              tabIndex={0}
              role="application"
              aria-label="The orb's screen. Drag a shape to move it; arrow keys nudge the picked one, Delete removes it."
              onPointerDown={() => setSelected(null)}
              onPointerMove={handlePointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onKeyDown={handleKeyDown}
            >
              <defs>
                <clipPath id={clipId}>
                  <circle cx={half} cy={half} r={half} />
                </clipPath>
              </defs>
              <g clipPath={`url(#${clipId})`}>
                <rect width={SCREEN_SIZE} height={SCREEN_SIZE} fill={cssColor(drawing.background, "#000")} />
                {shapes.map((shape, i) => (
                  <ShapeView key={i} shape={shape} background={drawing.background} />
                ))}
              </g>

              {/* What picks a shape up: a box round each, later ones on top,
                  as they're drawn. */}
              {shapes.map((shape, i) => {
                const b = shapeBounds(shape);
                const pad = 3 * px;
                return (
                  <rect
                    key={i}
                    className="drawing-hit"
                    x={b.x - pad}
                    y={b.y - pad}
                    width={b.width + pad * 2}
                    height={b.height + pad * 2}
                    onPointerDown={(e) => startDrag(e, i, "move")}
                  />
                );
              })}

              {box && (
                <rect
                  className="drawing-selection"
                  x={box.x - 2 * px}
                  y={box.y - 2 * px}
                  width={box.width + 4 * px}
                  height={box.height + 4 * px}
                  strokeWidth={px}
                  strokeDasharray={`${4 * px} ${3 * px}`}
                />
              )}
              {handle && selected !== null && (
                <circle
                  className="drawing-handle"
                  cx={handle.x}
                  cy={handle.y}
                  r={5 * px}
                  strokeWidth={1.5 * px}
                  style={{ cursor: handle.cursor }}
                  onPointerDown={(e) => startDrag(e, selected, "resize")}
                />
              )}
            </svg>
          </div>
          <div className="button-row">
            <button type="button" disabled={!history.canUndo} title="Undo (Ctrl+Z)" onClick={() => history.undo()}>
              Undo
            </button>
            <button type="button" disabled={!history.canRedo} title="Redo (Ctrl+Y)" onClick={() => history.redo()}>
              Redo
            </button>
            <button type="button" aria-pressed={zoom} onClick={() => setZoom((z) => !z)}>
              {zoom ? "Actual size" : "Zoom 2×"}
            </button>
          </div>
          <p className="field-hint">
            Anything outside the circle is off the screen. Text here is close, not exact: the orb uses its own fonts.
          </p>
        </div>

        <div className="clock-face-builder-options">
          <label className="field">
            Name
            <input
              value={name}
              placeholder="Untitled drawing"
              maxLength={60}
              data-own-undo
              onChange={(e) => editEditor({ name: e.target.value })}
            />
          </label>

          <div className="field">
            <span>Add</span>
            <div className="button-row drawing-tools">
              {TOOLS.map((tool) => (
                <button
                  key={tool.type}
                  type="button"
                  disabled={shapes.length >= MAX_SHAPES}
                  onClick={() => addShape(tool.type)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d={tool.icon} />
                  </svg>
                  {tool.label}
                </button>
              ))}
            </div>
            {shapes.length >= MAX_SHAPES && (
              <p className="field-hint">That's the most one drawing can hold ({MAX_SHAPES} shapes).</p>
            )}
          </div>

          <ColorSwatches
            label="Background"
            value={drawing.background}
            onChange={(background) => history.commit({ ...drawing, background })}
          />

          <div className="field">
            <span>Shapes</span>
            {shapes.length === 0 ? (
              <p className="field-hint">None yet. Add one above; later shapes are drawn over earlier ones.</p>
            ) : (
              <ol className="drawing-shape-list">
                {shapes.map((shape, i) => (
                  <li key={i}>
                    <button
                      type="button"
                      className="drawing-shape-pick"
                      aria-pressed={selected === i}
                      onClick={() => setSelected(selected === i ? null : i)}
                    >
                      <span className="drawing-shape-swatch" style={{ backgroundColor: cssColor(shape.color, "#fff") }} />
                      {describeShape(shape)}
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Remove ${describeShape(shape)}`}
                      title="Remove"
                      onClick={() => removeShape(i)}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M6 6l12 12M18 6L6 18" />
                      </svg>
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </div>

          {current && selected !== null && (
            <ShapeFields key={selected} shape={current} onChange={(shape) => setShape(selected, shape, `field-${selected}`)} />
          )}

          {error && <p className="field-error">{error}</p>}

          {confirm === "delete" ? (
            <div className="profile-row-confirm">
              <span className="field-hint">
                Delete '{original?.name}'? Screens showing it keep their own copy. Can't be undone.
              </span>
              <div className="button-row">
                <button type="button" onClick={() => setConfirm(null)}>
                  Keep it
                </button>
                <button type="button" className="destructive" disabled={busy} onClick={() => void handleDelete()}>
                  Delete
                </button>
              </div>
            </div>
          ) : (
            <div className="button-row clock-face-builder-actions">
              {editor.id && (
                <button type="button" className="destructive" disabled={busy} onClick={() => setConfirm("delete")}>
                  Delete
                </button>
              )}
              <span className="clock-face-builder-spacer" />
              {editor.id && (
                <button type="button" disabled={busy} onClick={() => void handleSave(true)}>
                  Save as new
                </button>
              )}
              <button
                type="button"
                className="clock-face-save"
                disabled={busy || (!!editor.id && !changed && forScreen === null)}
                onClick={() => void handleSave()}
              >
                {busy ? "Saving…" : forScreen !== null ? `Save and use on screen ${forScreen + 1}` : "Save"}
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function ColorSwatches({ label, value, onChange }: { label: string; value: string | undefined; onChange: (name: DrawingColor) => void }) {
  const current = value?.toLowerCase().replace(/ /g, "") === "grey" ? "lightgrey" : value?.toLowerCase();
  return (
    <div className="field color-field">
      <span>
        {label}: {current && current in COLOR_LABELS ? COLOR_LABELS[current as DrawingColor] : (value ?? "White")}
      </span>
      <div className="color-presets" role="group" aria-label={label}>
        {COLOR_NAMES.map((name) => (
          <button
            key={name}
            type="button"
            className="color-preset"
            style={{ backgroundColor: cssColor(name, "#000") }}
            title={COLOR_LABELS[name]}
            aria-label={COLOR_LABELS[name]}
            aria-pressed={current === name}
            onClick={() => onChange(name)}
          />
        ))}
      </div>
    </div>
  );
}

function NumberField({ label, value, min, max, onChange }: { label: string; value: number; min?: number; max?: number; onChange: (n: number) => void }) {
  return (
    <label className="field drawing-number">
      {label}
      <input
        type="number"
        className="mono-num"
        value={value}
        min={min}
        max={max}
        step={1}
        onChange={(e) => {
          const n = e.currentTarget.valueAsNumber;
          if (Number.isFinite(n)) onChange(Math.round(n));
        }}
      />
    </label>
  );
}

function Chips<T extends string | number>({ label, options, value, onChange }: { label: string; options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="field">
      <span>{label}</span>
      <div className="clock-face-chips" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button key={String(o.value)} type="button" role="radio" aria-checked={o.value === value} onClick={() => onChange(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const H_ALIGN = [
  { value: "l", label: "Left" },
  { value: "c", label: "Centre" },
  { value: "r", label: "Right" },
];
const V_ALIGN = [
  { value: "t", label: "Top" },
  { value: "m", label: "Middle" },
  { value: "b", label: "Bottom" },
];

/** The picked shape's settings, exactly. */
function ShapeFields({ shape, onChange }: { shape: Shape; onChange: (shape: Shape) => void }) {
  const position = (
    <div className="drawing-number-row">
      <NumberField label="X" value={shape.x} onChange={(x) => onChange({ ...shape, x })} />
      <NumberField label="Y" value={shape.y} onChange={(y) => onChange({ ...shape, y })} />
    </div>
  );
  const filled = (s: Extract<Shape, { filled?: boolean }>) => (
    <label className="field-checkbox">
      <input type="checkbox" checked={!!s.filled} onChange={(e) => onChange({ ...s, filled: e.target.checked })} />
      Filled
    </label>
  );

  return (
    <div className="drawing-shape-fields">
      <h4>{describeShape(shape)}</h4>
      {shape.type === "text" && <TextFields shape={shape} onChange={onChange} />}
      {position}
      {shape.type === "rectangle" && (
        <>
          <div className="drawing-number-row">
            <NumberField label="Width" value={shape.width} min={1} onChange={(width) => onChange({ ...shape, width })} />
            <NumberField label="Height" value={shape.height} min={1} onChange={(height) => onChange({ ...shape, height })} />
          </div>
          {filled(shape)}
        </>
      )}
      {shape.type === "circle" && (
        <>
          <div className="drawing-number-row">
            <NumberField label="Radius" value={shape.radius} min={1} onChange={(radius) => onChange({ ...shape, radius })} />
          </div>
          {filled(shape)}
        </>
      )}
      {(shape.type === "line" || shape.type === "triangle" || shape.type === "arc") && (
        <p className="field-hint">Drag it to move it. Its other settings come with the {shape.type} tool, not built yet.</p>
      )}
      <ColorSwatches label="Colour" value={shape.color} onChange={(color) => onChange({ ...shape, color })} />
    </div>
  );
}

function TextFields({ shape, onChange }: { shape: TextShape; onChange: (shape: Shape) => void }) {
  const font = FONTS.find((f) => f.font === (shape.font ?? 2)) ?? FONTS[1];
  const { anchor, baseline } = textAnchoring(shape.alignment);
  const h = anchor === "start" ? "l" : anchor === "end" ? "r" : "c";
  const v = baseline === "hanging" ? "t" : baseline === "alphabetic" ? "b" : "m";

  return (
    <>
      <label className="field">
        Text
        <input value={shape.text} maxLength={60} onChange={(e) => onChange({ ...shape, text: e.target.value })} />
      </label>
      <Chips
        label="Font"
        options={FONTS.map((f) => ({ value: f.font, label: f.label }))}
        value={font.font}
        onChange={(f) => onChange({ ...shape, font: f })}
      />
      {font.digitsOnly && <p className="field-hint">This font only has digits and a few marks like : . - so letters won't show.</p>}
      <div className="drawing-number-row">
        <NumberField label="Size" value={shape.size ?? 2} min={1} max={6} onChange={(size) => onChange({ ...shape, size: Math.min(6, Math.max(1, size)) })} />
      </div>
      <Chips label="Across" options={H_ALIGN} value={h} onChange={(nh) => onChange({ ...shape, alignment: `${v}${nh}` })} />
      <Chips label="Down" options={V_ALIGN} value={v} onChange={(nv) => onChange({ ...shape, alignment: `${nv}${h}` })} />
      <p className="field-hint">X and Y are where that side of the text sits.</p>
    </>
  );
}
