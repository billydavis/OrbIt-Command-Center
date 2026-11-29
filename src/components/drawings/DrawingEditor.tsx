import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { EditorHeader } from "../shell/EditorHeader";
import {
  DRAWING_COLORS,
  MAX_SHAPES,
  SCREEN_SIZE,
  angleAt,
  arcPath,
  arcPoint,
  cssColor,
  describeShape,
  drawingParams,
  drawingSource,
  fromClockDegrees,
  hasUneditableParts,
  moveShape,
  newShape,
  parseDrawingSource,
  sameDrawing,
  shapeBounds,
  textAnchoring,
  toClockDegrees,
  type ArcShape,
  type Drawing,
  type DrawingColor,
  type Shape,
  type ShapeType,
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

const TOOLS: { type: ShapeType; label: string; icon: string }[] = [
  { type: "text", label: "Text", icon: "M5 6h14M12 6v13" },
  { type: "rectangle", label: "Rectangle", icon: "M4 6h16v12H4z" },
  { type: "circle", label: "Circle", icon: "M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16" },
  { type: "line", label: "Line", icon: "M5 19L19 5" },
  { type: "triangle", label: "Triangle", icon: "M12 4l8 15H4z" },
  { type: "arc", label: "Arc", icon: "M5 16a8 8 0 1 1 14 0" },
];

type Drag = {
  /** Counts drags, so each one is a single step to undo. */
  id: number;
  index: number;
  /** Moving the whole shape, or dragging one of its handles (by the handle's id). */
  handle: string | null;
  startX: number;
  startY: number;
  original: Shape;
};

interface Handle {
  id: string;
  x: number;
  y: number;
  cursor: string;
  label: string;
}

/** The points of a shape that can be dragged to change it, apart from moving it. */
function handlesFor(shape: Shape): Handle[] {
  switch (shape.type) {
    case "rectangle":
      return [{ id: "corner", x: shape.x + shape.width, y: shape.y + shape.height, cursor: "nwse-resize", label: "Size" }];
    case "circle":
      return [{ id: "radius", x: shape.x + shape.radius, y: shape.y, cursor: "ew-resize", label: "Radius" }];
    case "line":
      return [
        { id: "p1", x: shape.x, y: shape.y, cursor: "crosshair", label: "Start" },
        { id: "p2", x: shape.x2, y: shape.y2, cursor: "crosshair", label: "End" },
      ];
    case "triangle":
      return [
        { id: "p1", x: shape.x, y: shape.y, cursor: "crosshair", label: "Corner 1" },
        { id: "p2", x: shape.x2, y: shape.y2, cursor: "crosshair", label: "Corner 2" },
        { id: "p3", x: shape.x3, y: shape.y3, cursor: "crosshair", label: "Corner 3" },
      ];
    case "arc": {
      const { x, y, radius, innerRadius } = shape;
      let end = shape.angleEnd;
      if (end <= shape.angleStart) end += 360;
      const mid = (shape.angleStart + end) / 2;
      const band = (radius + innerRadius) / 2;
      const at = (r: number, deg: number) => {
        const [px, py] = arcPoint(x, y, r, deg);
        return { x: px, y: py };
      };
      return [
        { id: "start", ...at(band, shape.angleStart), cursor: "grab", label: "Start" },
        { id: "end", ...at(band, end), cursor: "grab", label: "End" },
        { id: "outer", ...at(radius, mid), cursor: "move", label: "Outer radius" },
        { id: "inner", ...at(innerRadius, mid), cursor: "move", label: "Inner radius" },
      ];
    }
    default:
      return [];
  }
}

/** The shape as it is with one of its handles dragged to `at` (moved dx, dy from where it started). */
function dragHandle(o: Shape, handle: string, at: { x: number; y: number }, dx: number, dy: number): Shape {
  const px = Math.round(at.x);
  const py = Math.round(at.y);
  const dist = (cx: number, cy: number) => Math.round(Math.hypot(at.x - cx, at.y - cy));
  switch (o.type) {
    case "rectangle":
      return { ...o, width: Math.max(1, o.width + dx), height: Math.max(1, o.height + dy) };
    case "circle":
      return { ...o, radius: Math.max(1, dist(o.x, o.y)) };
    case "line":
      return handle === "p1" ? { ...o, x: px, y: py } : { ...o, x2: px, y2: py };
    case "triangle":
      return handle === "p1" ? { ...o, x: px, y: py } : handle === "p2" ? { ...o, x2: px, y2: py } : { ...o, x3: px, y3: py };
    case "arc": {
      const angle = angleAt(o.x, o.y, at.x, at.y);
      if (handle === "start") return { ...o, angleStart: angle };
      if (handle === "end") return { ...o, angleEnd: angle };
      // The inner edge stays inside the outer one.
      if (handle === "outer") return { ...o, radius: Math.max(1, o.innerRadius + 1, dist(o.x, o.y)) };
      return { ...o, innerRadius: Math.min(o.radius - 1, Math.max(0, dist(o.x, o.y))) };
    }
    default:
      return o;
  }
}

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
  // The panel beside the screen: the tools and fields, or the drawing as JSON.
  const [view, setView] = useState<"design" | "source">("design");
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

  function addShape(type: ShapeType) {
    if (shapes.length >= MAX_SHAPES) return;
    setShapes([...shapes, newShape(type)]);
    setSelected(shapes.length);
  }

  /** Moves a shape one place earlier (drawn under more) or later (over more), keeping it picked. */
  function reorder(index: number, by: -1 | 1) {
    const to = index + by;
    if (to < 0 || to >= shapes.length) return;
    const next = [...shapes];
    [next[index], next[to]] = [next[to], next[index]];
    setShapes(next);
    setSelected(to);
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

  function startDrag(e: PointerEvent, index: number, handle: string | null) {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    svgRef.current?.focus();
    const at = pointerAt(e);
    drag.current = { id: ++dragCount.current, index, handle, startX: at.x, startY: at.y, original: shapes[index] };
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
    // A click that hasn't moved yet isn't a change to undo.
    if (dx === 0 && dy === 0 && shapes[d.index] === o) return;
    setShape(d.index, d.handle === null ? moveShape(o, dx, dy) : dragHandle(o, d.handle, at, dx, dy), key);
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
  const handles = current ? handlesFor(current) : [];

  return (
    <section ref={sectionRef} className="clock-face-builder editor-stage" aria-labelledby="drawing-editor-title">
      <EditorHeader
        trail={forScreen !== null ? ["Screens", `Screen ${forScreen}`] : ["Library", "Drawings"]}
        title={editor.id ? (original?.name ?? "Drawing") : "New drawing"}
        titleId="drawing-editor-title"
        backTo={forScreen !== null ? `screen ${forScreen}` : "Library"}
        confirmingDiscard={confirm === "discard"}
        onBack={handleClose}
      />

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
              {shapes.map((shape, i) => (
                <HitShape key={i} shape={shape} px={px} onPointerDown={(e) => startDrag(e, i, null)} />
              ))}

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
              {selected !== null &&
                handles.map((h) => (
                  <circle
                    key={h.id}
                    className="drawing-handle"
                    cx={h.x}
                    cy={h.y}
                    r={5 * px}
                    strokeWidth={1.5 * px}
                    style={{ cursor: h.cursor }}
                    onPointerDown={(e) => startDrag(e, selected, h.id)}
                  >
                    <title>{h.label}</title>
                  </circle>
                ))}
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

          <div className="clock-face-chips" role="radiogroup" aria-label="Edit with">
            <button type="button" role="radio" aria-checked={view === "design"} onClick={() => setView("design")}>
              Design
            </button>
            <button type="button" role="radio" aria-checked={view === "source"} onClick={() => setView("source")}>
              Source
            </button>
          </div>

          {view === "source" ? (
            <SourcePanel drawing={drawing} onChange={(d) => history.commit(d, "source")} />
          ) : (
            <>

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
                      aria-label={`Move ${describeShape(shape)} up the list: drawn earlier, under more`}
                      title="Move up (drawn earlier, under more)"
                      disabled={i === 0}
                      onClick={() => reorder(i, -1)}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M12 19V5M6 11l6-6 6 6" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Move ${describeShape(shape)} down the list: drawn later, over more`}
                      title="Move down (drawn later, over more)"
                      disabled={i === shapes.length - 1}
                      onClick={() => reorder(i, 1)}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M12 5v14M6 13l6 6 6-6" />
                      </svg>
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
            </>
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
                {busy ? "Saving…" : forScreen !== null ? `Save and use on screen ${forScreen}` : "Save"}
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
  // What x, y is for each shape.
  const at =
    shape.type === "line" ? "Start " : shape.type === "triangle" ? "Corner 1 " : shape.type === "circle" || shape.type === "arc" ? "Centre " : "";
  const position = (
    <div className="drawing-number-row">
      <NumberField label={`${at}X`} value={shape.x} onChange={(x) => onChange({ ...shape, x })} />
      <NumberField label={`${at}Y`} value={shape.y} onChange={(y) => onChange({ ...shape, y })} />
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
      {shape.type === "line" && (
        <div className="drawing-number-row">
          <NumberField label="End X" value={shape.x2} onChange={(x2) => onChange({ ...shape, x2 })} />
          <NumberField label="End Y" value={shape.y2} onChange={(y2) => onChange({ ...shape, y2 })} />
        </div>
      )}
      {shape.type === "triangle" && (
        <>
          <div className="drawing-number-row">
            <NumberField label="Corner 2 X" value={shape.x2} onChange={(x2) => onChange({ ...shape, x2 })} />
            <NumberField label="Corner 2 Y" value={shape.y2} onChange={(y2) => onChange({ ...shape, y2 })} />
          </div>
          <div className="drawing-number-row">
            <NumberField label="Corner 3 X" value={shape.x3} onChange={(x3) => onChange({ ...shape, x3 })} />
            <NumberField label="Corner 3 Y" value={shape.y3} onChange={(y3) => onChange({ ...shape, y3 })} />
          </div>
          {filled(shape)}
        </>
      )}
      {shape.type === "arc" && <ArcFields shape={shape} onChange={onChange} />}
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

/** An arc's ring or slice, with its angles shown like a clock's: 0° at 12 o'clock, clockwise. */
function ArcFields({ shape, onChange }: { shape: ArcShape; onChange: (shape: Shape) => void }) {
  return (
    <>
      <div className="drawing-number-row">
        <NumberField
          label="Radius"
          value={shape.radius}
          min={1}
          onChange={(radius) => onChange({ ...shape, radius: Math.max(1, radius), innerRadius: Math.min(shape.innerRadius, Math.max(0, radius - 1)) })}
        />
        <NumberField
          label="Inner radius"
          value={shape.innerRadius}
          min={0}
          max={shape.radius - 1}
          onChange={(innerRadius) => onChange({ ...shape, innerRadius: Math.min(shape.radius - 1, Math.max(0, innerRadius)) })}
        />
      </div>
      <div className="drawing-number-row">
        <NumberField
          label="From (°)"
          value={toClockDegrees(shape.angleStart)}
          onChange={(deg) => onChange({ ...shape, angleStart: fromClockDegrees(deg) })}
        />
        <NumberField
          label="To (°)"
          value={toClockDegrees(shape.angleEnd)}
          onChange={(deg) => onChange({ ...shape, angleEnd: fromClockDegrees(deg) })}
        />
      </div>
      <p className="field-hint">
        0° is 12 o'clock, going clockwise: 90° is 3 o'clock. An inner radius of 0 makes a slice. Drag the handles on the screen to
        change the ends and the edges.
      </p>
    </>
  );
}

/**
 * The drawing as JSON, as it's sent to the orb: type or paste one in and
 * it draws as you go. A whole screen copied from GET /screens works too.
 * While what's typed isn't valid it says why and the screen keeps the last
 * good drawing; anything the editor doesn't draw is pointed out, since
 * saving won't keep it.
 */
function SourcePanel({ drawing, onChange }: { drawing: Drawing; onChange: (d: Drawing) => void }) {
  const [text, setText] = useState(() => drawingSource(drawing));
  const [error, setError] = useState<string | null>(null);
  const [dropped, setDropped] = useState(false);
  const [copied, setCopied] = useState(false);

  // Changed from outside (an undo, say): show it, unless it's what's typed.
  useEffect(() => {
    try {
      if (sameDrawing(parseDrawingSource(text).drawing, drawing)) return;
    } catch {
      // What's typed doesn't parse; the drawing changed some other way.
    }
    setText(drawingSource(drawing));
    setError(null);
    setDropped(false);
    // Only when the drawing changes, not on every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawing]);

  function handleChange(value: string) {
    setText(value);
    try {
      const { drawing: next, params } = parseDrawingSource(value);
      setError(null);
      setDropped(hasUneditableParts(params) || next.shapes.length > MAX_SHAPES);
      const kept = next.shapes.length > MAX_SHAPES ? { ...next, shapes: next.shapes.slice(0, MAX_SHAPES) } : next;
      if (!sameDrawing(kept, drawing)) onChange(kept);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(drawingSource(drawing));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Nothing to report: the text is right there to select.
    }
  }

  return (
    <div className="field drawing-source">
      <label htmlFor="drawing-source-text">The drawing as JSON, as it's sent to the orb</label>
      <textarea
        id="drawing-source-text"
        className="json-editor"
        rows={18}
        value={text}
        spellCheck={false}
        onChange={(e) => handleChange(e.currentTarget.value)}
      />
      {error ? (
        <p className="field-error">{error} The screen shows the last drawing that worked.</p>
      ) : dropped ? (
        <p className="field-hint">
          Some of this isn't something the editor draws (plain text, a label, an image, or past {MAX_SHAPES} shapes), so saving
          won't keep it. For that, use the screen's own JSON under Advanced.
        </p>
      ) : (
        <p className="field-hint">
          One shape a line: {`{ "type": "circle", "x": 120, "y": 120, "radius": 40, "color": "cyan", "filled": 1 }`}. Arc angles here
          are the orb's own, 0 at 6 o'clock.
        </p>
      )}
      <div className="button-row">
        <button type="button" onClick={() => void handleCopy()}>
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

/**
 * What picks a shape up on the screen: the shape itself, not the box round
 * it, so an outline or a ring doesn't grab clicks meant for what's inside
 * it. Thin lines and outlines get a few pixels either side to aim at; text
 * is picked by its box. Never drawn, only hit.
 */
function HitShape({ shape, px, onPointerDown }: { shape: Shape; px: number; onPointerDown: (e: PointerEvent) => void }) {
  const edge = {
    fill: "none",
    stroke: "transparent",
    strokeWidth: 8 * px,
    pointerEvents: "stroke" as const,
    className: "drawing-hit",
    onPointerDown,
  };
  const area = { fill: "transparent", pointerEvents: "all" as const, className: "drawing-hit", onPointerDown };
  switch (shape.type) {
    case "text": {
      const b = shapeBounds(shape);
      return <rect x={b.x - 3 * px} y={b.y - 3 * px} width={b.width + 6 * px} height={b.height + 6 * px} {...area} />;
    }
    case "line":
      return <line x1={shape.x} y1={shape.y} x2={shape.x2} y2={shape.y2} {...edge} />;
    case "rectangle": {
      const b = shapeBounds(shape);
      return <rect x={b.x} y={b.y} width={b.width} height={b.height} {...(shape.filled ? area : edge)} />;
    }
    case "circle":
      return <circle cx={shape.x} cy={shape.y} r={Math.max(0, shape.radius)} {...(shape.filled ? area : edge)} />;
    case "triangle":
      return (
        <polygon
          points={`${shape.x},${shape.y} ${shape.x2},${shape.y2} ${shape.x3},${shape.y3}`}
          {...(shape.filled ? area : edge)}
        />
      );
    case "arc":
      return <path d={arcPath(shape)} fillRule="evenodd" {...area} />;
  }
}
