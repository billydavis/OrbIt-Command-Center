import type { ControlType, ScreenSlot } from "../../lib/types";
import { CONTROL_LABELS } from "../../lib/controlLabels";
import { boundFeeds } from "../../lib/feedBindings";
import { wallLabelDetail } from "../../lib/wallLabel";
import { useDrawingsStore } from "../../stores/drawingsStore";
import { useClockFacesStore } from "../../stores/clockFacesStore";
import { ScreenPreview } from "./ScreenPreview";

interface ScreenTileProps {
  index: number;
  slot?: ScreenSlot;
  /** The control the orb is keeping settings for on this (blank) screen; see ScreenSlot.savedControl. */
  keeping?: string;
  selected: boolean;
  dirty: boolean;
  onSelect: (index: number) => void;
}

// One of the orb's screens hung on the wall: a picture of what it shows
// (ScreenPreview), and under it a wall label with its number, the control,
// and where that control's content comes from (a drawing's name, a clock
// face, a feed, a place). A mark on the label says whether the orb has it
// yet: hollow for changed here and not applied, filled for on the orb.
export function ScreenTile({ index, slot, keeping, selected, dirty, onSelect }: ScreenTileProps) {
  const control = (slot?.control as ControlType | undefined) ?? "blank";
  const label = CONTROL_LABELS[control] ?? slot?.control ?? "Unassigned";
  const drawings = useDrawingsStore((s) => s.drawings);
  const clockFaces = useClockFacesStore((s) => s.faces);
  const feeds = slot ? Object.values(boundFeeds(slot.params)) : [];
  const detail = keeping
    ? `Keeping ${CONTROL_LABELS[keeping as ControlType] ?? keeping} (not in this firmware)`
    : slot
      ? wallLabelDetail(control, slot.params, { drawings, clockFaces })
      : null;
  const description = detail ? `${label}, ${detail}` : label;
  const state = dirty ? "Changed, not applied yet" : "On the orb";

  return (
    <button
      type="button"
      className={`screen-tile${selected ? " screen-tile-selected" : ""}${dirty ? " screen-tile-dirty" : ""}`}
      onClick={() => onSelect(index)}
      aria-pressed={selected}
      aria-label={`Screen ${index}: ${description}. ${state}.`}
      title={`Screen ${index}: ${description}`}
    >
      {/* Keyed on what it shows, so a change replays the settle. */}
      <span className="screen-tile-circle" key={`${control}|${detail ?? ""}`}>
        <ScreenPreview control={slot?.control ?? "blank"} params={slot?.params ?? {}} screen={index} />
      </span>
      <span className="wall-label">
        <span className="wall-label-title">
          <span className="wall-label-index mono-num">{index}</span>
          <span className="wall-label-control">{label}</span>
          <span className={`state-mark${dirty ? " state-mark-changed" : ""}`} aria-hidden="true" />
        </span>
        {detail && <span className={`wall-label-detail${feeds.length > 0 ? " wall-label-feed" : ""}`}>{detail}</span>}
      </span>
    </button>
  );
}
