import { useState } from "react";
import { CONTROL_LABELS } from "../../lib/controlLabels";
import { SCREEN_COUNT, type ControlType } from "../../lib/types";
import { useLayoutDraftStore } from "../../stores/layoutDraftStore";

// Where something from the Library or Feeds is on the orb, and the control
// that puts it on a screen. Shared by the Library and Feeds spaces so the
// two say "on the orb" and "not applied yet" the same way.

/** Where a work is: on screens the orb has (applied), and on screens only in the draft (waiting for Apply). */
export interface Placement {
  applied: number[];
  waiting: number[];
}

export type Slot = { control: string; params: Record<string, unknown> };

/**
 * Splits the screens a test picks out into applied and waiting: a screen
 * counts as applied when the orb has the work there now, and as waiting
 * when only the draft does.
 */
export function placement(draft: Record<number, Slot>, live: Record<number, Slot>, has: (slot: Slot) => boolean): Placement {
  const applied: number[] = [];
  const waiting: number[] = [];
  for (let n = 0; n < SCREEN_COUNT; n++) {
    const d = draft[n];
    if (!d || !has(d)) continue;
    const l = live[n];
    (l && has(l) ? applied : waiting).push(n);
  }
  return { applied, waiting };
}

export const onAny = (p: Placement) => [...p.applied, ...p.waiting];

/** "On screen 1", "On screens 1, 3", or "Not on a screen", for what the orb has. */
function appliedLabel(screens: number[]): string {
  if (screens.length === 0) return "Not on a screen";
  return screens.length === 1 ? `On screen ${screens[0]}` : `On screens ${screens.join(", ")}`;
}

/** A placement in words: the orb's screens with a filled mark, waiting ones with a hollow orange one. */
export function Where({ placed }: { placed: Placement }) {
  return (
    <>
      {(placed.applied.length > 0 || placed.waiting.length === 0) && (
        <span className={`library-where${placed.applied.length ? " library-where-applied" : ""}`}>
          {appliedLabel(placed.applied)}
        </span>
      )}
      {placed.waiting.length > 0 && (
        <span className="library-where library-where-waiting">
          {placed.waiting.length === 1 ? `Screen ${placed.waiting[0]}` : `Screens ${placed.waiting.join(", ")}`}, not
          applied
        </span>
      )}
    </>
  );
}

/**
 * The five screens as small numbered buttons: hang this work on one. Each
 * says what that screen shows now and what pressing it would change, so
 * replacing another control is never a surprise.
 */
export function HangOn({
  placed,
  what,
  control,
  onHang,
  label = "Put on a screen",
  idPrefix = "library",
}: {
  label?: string;
  idPrefix?: string;
  placed: Placement;
  what: string;
  /** The control this work goes on. */
  control: ControlType;
  onHang: (screen: number) => void;
}) {
  const draft = useLayoutDraftStore((s) => s.draft);
  const [pointing, setPointing] = useState<number | null>(null);
  const on = onAny(placed);

  function describe(n: number): string {
    if (on.includes(n)) return `${what} is already on screen ${n}: show it`;
    const shows = (draft[n]?.control ?? "blank") as ControlType;
    if (shows === control) return `Put ${what} on screen ${n}`;
    return `Screen ${n} shows ${CONTROL_LABELS[shows] ?? shows}: switch it to ${CONTROL_LABELS[control]} with ${what}`;
  }

  return (
    <div className="field">
      <span id={`${idPrefix}-hang-label`}>{label}</span>
      <div className="library-hang" role="group" aria-labelledby={`${idPrefix}-hang-label`}>
        {Array.from({ length: SCREEN_COUNT }, (_, n) => (
          <button
            key={n}
            type="button"
            className={`library-hang-screen mono-num${placed.waiting.includes(n) ? " library-hang-waiting" : ""}`}
            aria-pressed={on.includes(n)}
            aria-label={describe(n)}
            title={describe(n)}
            onMouseEnter={() => setPointing(n)}
            onMouseLeave={() => setPointing(null)}
            onFocus={() => setPointing(n)}
            onBlur={() => setPointing(null)}
            onClick={() => onHang(n)}
          >
            {n}
          </button>
        ))}
      </div>
      <p className="field-hint">
        {pointing !== null ? `${describe(pointing)}.` : "Takes you to that screen; the change waits for Apply layout."}
      </p>
    </div>
  );
}
