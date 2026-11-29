// Drawings for the `custom` control: what the editor makes and the app saves
// (src-tauri/src/persistence/drawings.rs). A drawing is kept exactly as the
// board takes it, the control's params: `background` and a `data` array of
// shapes (docs/orbit-api.md, "`custom` control"). Putting one on a screen
// copies it into that screen's params.
//
// Both boards draw these: info-orbs (WebDataElement*Model) and Orbit Station
// (orbit/controls/CustomControl.cpp). The editor writes only what both read
// the same way: colour names, x/y/width/height for rectangles, a numeric
// or boolean `filled`, and arc angles counted clockwise from 6 o'clock.

export const SCREEN_SIZE = 240;

/**
 * The colour names both boards know, with the RGB565 value they draw (the
 * TFT_eSPI constants). `custom` takes names: info-orbs draws a number as
 * black. "grey" is the same as "lightgrey"; "violet" is left out because
 * info-orbs spells it "vilolet".
 */
export const DRAWING_COLORS = {
  black: 0x0000,
  navy: 0x000f,
  darkgreen: 0x03e0,
  darkcyan: 0x03ef,
  maroon: 0x7800,
  purple: 0x780f,
  olive: 0x7be0,
  lightgrey: 0xd69a,
  darkgrey: 0x7bef,
  blue: 0x001f,
  green: 0x07e0,
  cyan: 0x07ff,
  red: 0xf800,
  magenta: 0xf81f,
  yellow: 0xffe0,
  white: 0xffff,
  orange: 0xfda0,
  greenyellow: 0xb7e0,
  pink: 0xfe19,
  brown: 0x9a60,
  gold: 0xfea0,
  silver: 0xc618,
  skyblue: 0x867d,
} as const;

export type DrawingColor = keyof typeof DRAWING_COLORS;

interface ShapeBase {
  color?: string;
}

export interface TextShape extends ShapeBase {
  type: "text";
  x: number;
  y: number;
  text: string;
  /** TFT_eSPI's built-in fonts: 1, 2, 4, 6 (digits), 7 (7-segment), 8 (large digits). */
  font?: number;
  /** A whole-number multiplier on the font. */
  size?: number;
  /** Where x/y sits on the text: "tl", "tc", "tr", "ml", "mc", "mr", "bl", "bc", "br". */
  alignment?: string;
  background?: string;
}

export interface LineShape extends ShapeBase {
  type: "line";
  x: number;
  y: number;
  x2: number;
  y2: number;
}

export interface RectangleShape extends ShapeBase {
  type: "rectangle";
  x: number;
  y: number;
  width: number;
  height: number;
  filled?: boolean;
}

export interface CircleShape extends ShapeBase {
  type: "circle";
  x: number;
  y: number;
  radius: number;
  /**
   * Sent as 1 or 0, not true/false: info-orbs firmware from before the fix
   * in WebDataElementCircleModel.cpp only read it as a number.
   */
  filled?: boolean;
}

export interface TriangleShape extends ShapeBase {
  type: "triangle";
  x: number;
  y: number;
  x2: number;
  y2: number;
  x3: number;
  y3: number;
  filled?: boolean;
}

export interface ArcShape extends ShapeBase {
  type: "arc";
  x: number;
  y: number;
  radius: number;
  innerRadius: number;
  /** Degrees clockwise from 6 o'clock, as the board takes them. */
  angleStart: number;
  angleEnd: number;
}

export type Shape = TextShape | LineShape | RectangleShape | CircleShape | TriangleShape | ArcShape;
export type ShapeType = Shape["type"];

export interface Drawing {
  background: string;
  shapes: Shape[];
}

export const EMPTY_DRAWING: Drawing = { background: "black", shapes: [] };

// ---------------------------------------------------------------------------
// Reading and writing params

type Raw = Record<string, unknown>;

const isRecord = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown, fallback = 0): number => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : fallback);
const str = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);
const truthy = (v: unknown): boolean => (typeof v === "boolean" ? v : typeof v === "number" ? v !== 0 : false);

/** The first of `keys` that holds a number, as the boards read x1-or-x. */
function first(e: Raw, keys: string[], fallback = 0): number {
  for (const k of keys) if (typeof e[k] === "number") return num(e[k]);
  return fallback;
}

function readShape(e: unknown): Shape | null {
  if (!isRecord(e)) return null;
  const color = str(e.color);
  const x = first(e, ["x1", "x"]);
  const y = first(e, ["y1", "y"]);
  switch (e.type) {
    case "text":
    case "character": {
      const text = e.type === "text" ? str(e.text) : str(e.character)?.charAt(0);
      if (!text) return null;
      return {
        type: "text",
        x: num(e.x),
        y: num(e.y),
        text,
        font: typeof e.font === "number" ? num(e.font) : undefined,
        size: typeof e.size === "number" ? num(e.size) : undefined,
        alignment: str(e.alignment),
        background: str(e.background),
        color,
      };
    }
    case "line":
      return { type: "line", x: num(e.x), y: num(e.y), x2: num(e.x2), y2: num(e.y2), color };
    case "rectangle":
      return {
        type: "rectangle",
        x,
        y,
        width: typeof e.width === "number" ? num(e.width) : num(e.x2, x) - x,
        height: typeof e.height === "number" ? num(e.height) : num(e.y2, y) - y,
        filled: truthy(e.filled),
        color,
      };
    case "circle":
      return { type: "circle", x: num(e.x), y: num(e.y), radius: num(e.radius), filled: truthy(e.filled), color };
    case "triangle":
      return {
        type: "triangle",
        x,
        y,
        x2: num(e.x2),
        y2: num(e.y2),
        x3: num(e.x3),
        y3: num(e.y3),
        filled: truthy(e.filled),
        color,
      };
    case "arc":
      return {
        type: "arc",
        x: num(e.x),
        y: num(e.y),
        radius: num(e.radius),
        innerRadius: num(e.innerRadius),
        angleStart: num(e.angleStart),
        angleEnd: num(e.angleEnd),
        color,
      };
    default:
      return null;
  }
}

/**
 * A drawing from anything saved or read off a screen. Shapes the editor
 * doesn't know are dropped (the boards skip them too); a plain-string
 * `data` (word-wrapped text) has no shapes, so it reads as empty.
 */
export function readDrawing(raw: unknown): Drawing {
  if (!isRecord(raw)) return { ...EMPTY_DRAWING, shapes: [] };
  const shapes = Array.isArray(raw.data) ? raw.data.map(readShape).filter((s): s is Shape => s !== null) : [];
  return { background: str(raw.background) ?? "black", shapes };
}

function writeShape(shape: Shape): Raw {
  switch (shape.type) {
    case "circle":
      return { ...shape, filled: shape.filled ? 1 : 0 };
    default:
      return { ...shape };
  }
}

/** A drawing as the `custom` control's params, ready to save or send. */
export function drawingParams(drawing: Drawing): Raw {
  return { background: drawing.background, data: drawing.shapes.map(writeShape) };
}

// ---------------------------------------------------------------------------
// Drawing it in the browser

/** A colour param as CSS: a name the boards know, an RGB565 number, or `fallback`. */
export function cssColor(v: unknown, fallback: string): string {
  if (typeof v === "number" && v >= 0 && v <= 0xffff) return rgb565Css(v);
  if (typeof v !== "string" || !v) return fallback;
  const name = v.toLowerCase().replace(/ /g, "");
  if (name === "grey") return rgb565Css(DRAWING_COLORS.lightgrey);
  if (name in DRAWING_COLORS) return rgb565Css(DRAWING_COLORS[name as DrawingColor]);
  return "#000"; // an unknown name draws black, on both boards
}

function rgb565Css(c: number): string {
  const r5 = (c >> 11) & 0x1f;
  const g6 = (c >> 5) & 0x3f;
  const b5 = c & 0x1f;
  return `rgb(${(r5 << 3) | (r5 >> 2)} ${(g6 << 2) | (g6 >> 4)} ${(b5 << 3) | (b5 >> 2)})`;
}

/**
 * Roughly how tall each built-in font draws at size 1, in screen pixels.
 * The browser can't draw the board's bitmap fonts, so text in the app is
 * an approximation: right place and size, not the same letters.
 */
export const FONT_HEIGHTS: Record<number, number> = { 1: 8, 2: 16, 4: 26, 6: 48, 7: 48, 8: 75 };

export function fontHeight(font: number | undefined, size: number | undefined): number {
  return (FONT_HEIGHTS[font ?? 2] ?? FONT_HEIGHTS[2]) * Math.max(1, size ?? 2);
}

/** SVG text-anchor and dominant-baseline for a board alignment like "mc" or "top left". */
export function textAnchoring(alignment: string | undefined): { anchor: "start" | "middle" | "end"; baseline: "hanging" | "central" | "alphabetic" } {
  let a = (alignment ?? "mc").toLowerCase().trim();
  const space = a.indexOf(" ");
  if (space > 0) a = a[0] + a[space + 1];
  const v = a[0];
  const h = a[1];
  return {
    anchor: h === "l" ? "start" : h === "r" ? "end" : "middle",
    baseline: v === "t" ? "hanging" : v === "b" ? "alphabetic" : "central",
  };
}

/** A point at `deg` on a circle, in the board's arc angles (clockwise from 6 o'clock). */
export function arcPoint(cx: number, cy: number, r: number, deg: number): [number, number] {
  const a = (deg * Math.PI) / 180;
  return [cx - r * Math.sin(a), cy + r * Math.cos(a)];
}

/** An SVG path for a filled arc (a ring segment, or a wedge with no inner radius). */
export function arcPath(shape: ArcShape): string {
  const { x, y, radius: r, innerRadius: ir } = shape;
  let a0 = shape.angleStart;
  let a1 = shape.angleEnd;
  if (a1 <= a0) a1 += 360;
  const span = Math.min(a1 - a0, 360);
  if (r <= 0) return "";
  if (span >= 360) {
    // Two half-turns each, as one arc command can't draw a whole circle.
    const ring = (rr: number) =>
      `M${x} ${y - rr}A${rr} ${rr} 0 1 1 ${x} ${y + rr}A${rr} ${rr} 0 1 1 ${x} ${y - rr}Z`;
    return ir > 0 ? `${ring(r)}${ring(ir)}` : ring(r);
  }
  const large = span > 180 ? 1 : 0;
  const [ox0, oy0] = arcPoint(x, y, r, a0);
  const [ox1, oy1] = arcPoint(x, y, r, a0 + span);
  let d = `M${ox0} ${oy0}A${r} ${r} 0 ${large} 1 ${ox1} ${oy1}`;
  if (ir > 0) {
    const [ix1, iy1] = arcPoint(x, y, ir, a0 + span);
    const [ix0, iy0] = arcPoint(x, y, ir, a0);
    d += `L${ix1} ${iy1}A${ir} ${ir} 0 ${large} 0 ${ix0} ${iy0}`;
  } else {
    d += `L${x} ${y}`;
  }
  return `${d}Z`;
}

// ---------------------------------------------------------------------------
// Editing

/** The most shapes the editor lets one drawing hold (Orbit Station draws up to 400). */
export const MAX_SHAPES = 400;

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * A box round a shape, for picking it and outlining it. Text is measured
 * roughly (about 0.6 of its height per character), like it's drawn.
 */
export function shapeBounds(shape: Shape): Bounds {
  const box = (x0: number, y0: number, x1: number, y1: number): Bounds => ({
    x: Math.min(x0, x1),
    y: Math.min(y0, y1),
    width: Math.abs(x1 - x0),
    height: Math.abs(y1 - y0),
  });
  switch (shape.type) {
    case "text": {
      const h = fontHeight(shape.font, shape.size);
      const w = Math.max(h * 0.3, shape.text.length * h * 0.6);
      const { anchor, baseline } = textAnchoring(shape.alignment);
      const x = anchor === "start" ? shape.x : anchor === "end" ? shape.x - w : shape.x - w / 2;
      const y = baseline === "hanging" ? shape.y : baseline === "alphabetic" ? shape.y - h : shape.y - h / 2;
      return { x, y, width: w, height: h };
    }
    case "line":
      return box(shape.x, shape.y, shape.x2, shape.y2);
    case "rectangle":
      return box(shape.x, shape.y, shape.x + shape.width, shape.y + shape.height);
    case "circle":
    case "arc":
      return box(shape.x - shape.radius, shape.y - shape.radius, shape.x + shape.radius, shape.y + shape.radius);
    case "triangle": {
      const xs = [shape.x, shape.x2, shape.x3];
      const ys = [shape.y, shape.y2, shape.y3];
      return box(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
    }
  }
}

/** The shape moved by dx, dy: every point of it, so lines and triangles keep their form. */
export function moveShape<T extends Shape>(shape: T, dx: number, dy: number): T {
  const moved = { ...shape, x: shape.x + dx, y: shape.y + dy };
  if (moved.type === "line" || moved.type === "triangle") {
    moved.x2 += dx;
    moved.y2 += dy;
  }
  if (moved.type === "triangle") {
    moved.x3 += dx;
    moved.y3 += dy;
  }
  return moved;
}

/**
 * The board's arc angle (clockwise from 6 o'clock) of a point seen from a
 * centre, a whole number of degrees from 0 to 359.
 */
export function angleAt(cx: number, cy: number, x: number, y: number): number {
  const deg = Math.round((Math.atan2(-(x - cx), y - cy) * 180) / Math.PI);
  return ((deg % 360) + 360) % 360;
}

/**
 * The editor shows arc angles like a clock, 0 at 12 o'clock and clockwise;
 * the boards count from 6 o'clock. Converting is half a turn either way.
 */
export const toClockDegrees = (board: number): number => (((board + 180) % 360) + 360) % 360;
export const fromClockDegrees = (clock: number): number => (((clock + 180) % 360) + 360) % 360;

/** What each tool adds, in the middle of the screen. */
export function newShape(type: ShapeType): Shape {
  switch (type) {
    case "text":
      return { type: "text", x: 120, y: 120, text: "Hello", font: 2, size: 2, alignment: "mc", color: "white" };
    case "rectangle":
      return { type: "rectangle", x: 80, y: 90, width: 80, height: 60, filled: true, color: "cyan" };
    case "circle":
      return { type: "circle", x: 120, y: 120, radius: 40, filled: false, color: "orange" };
    case "line":
      return { type: "line", x: 70, y: 150, x2: 170, y2: 90, color: "yellow" };
    case "triangle":
      return { type: "triangle", x: 120, y: 75, x2: 165, y2: 155, x3: 75, y3: 155, filled: true, color: "magenta" };
    case "arc":
      // From 12 o'clock round to 4 o'clock, as a thick ring.
      return {
        type: "arc",
        x: 120,
        y: 120,
        radius: 90,
        innerRadius: 75,
        angleStart: fromClockDegrees(0),
        angleEnd: fromClockDegrees(120),
        color: "green",
      };
  }
}

/** A short name for a shape, for the list of them. */
export function describeShape(shape: Shape): string {
  switch (shape.type) {
    case "text":
      return `Text "${shape.text.length > 16 ? `${shape.text.slice(0, 15)}…` : shape.text}"`;
    case "rectangle":
      return `Rectangle ${Math.abs(shape.width)}×${Math.abs(shape.height)}`;
    case "circle":
      return `Circle r${shape.radius}`;
    case "line":
      return "Line";
    case "triangle":
      return "Triangle";
    case "arc":
      return shape.innerRadius > 0 ? `Arc r${shape.radius}` : `Slice r${shape.radius}`;
  }
}

/** JSON with every object's keys sorted, so the same drawing compares equal however it was written. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_, v) =>
    isRecord(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v,
  );
}

/**
 * Whether two drawings draw the same, compared as the editor would send
 * them: a screen's params read back from the orb (keys in another order,
 * `filled: true` where the editor sends 1) still match the saved drawing
 * they were copied from.
 */
export function sameDrawing(a: Drawing, b: Drawing): boolean {
  return canonical(drawingParams(a)) === canonical(drawingParams(b));
}

/**
 * Whether a screen's params hold something the editor can't show, and
 * would drop on saving: plain-string text, a label, or shapes it doesn't
 * know (such as `image`).
 */
export function hasUneditableParts(params: Record<string, unknown>): boolean {
  if (typeof params.data === "string" && params.data !== "") return true;
  if (typeof params.label === "string" && params.label !== "") return true;
  return Array.isArray(params.data) && params.data.length !== readDrawing(params).shapes.length;
}

/**
 * A drawing typed or pasted as JSON: the custom control's params, or a
 * whole screen (`{ "control": "custom", "params": {...} }`) as GET /screens
 * reports one. Throws with a message for anything else.
 */
export function parseDrawingSource(text: string): { drawing: Drawing; params: Record<string, unknown> } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    throw new Error(`Not valid JSON: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (isRecord(parsed) && isRecord(parsed.params) && typeof parsed.control === "string") {
    if (parsed.control !== "custom") throw new Error(`That's a ${parsed.control} screen, not a custom one.`);
    parsed = parsed.params;
  }
  if (!isRecord(parsed)) throw new Error('Expected an object, like { "background": "black", "data": [ ... ] }.');
  if (parsed.data !== undefined && !Array.isArray(parsed.data) && typeof parsed.data !== "string") {
    throw new Error('"data" should be a list of shapes.');
  }
  return { drawing: readDrawing(parsed), params: parsed };
}

/** A drawing as the editor's Source shows it: the params, two-space indented, one shape a line. */
export function drawingSource(drawing: Drawing): string {
  const params = drawingParams(drawing);
  const shapes = (params.data as Raw[]).map((shape) => `    ${JSON.stringify(shape)}`);
  return `{\n  "background": ${JSON.stringify(params.background)},\n  "data": [${shapes.length ? `\n${shapes.join(",\n")}\n  ` : ""}]\n}`;
}
