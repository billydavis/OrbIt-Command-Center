import { useRef, type KeyboardEvent } from "react";

export type Space = "screens" | "library" | "feeds" | "orb";

export const SPACES: { id: Space; label: string }[] = [
  { id: "screens", label: "Screens" },
  { id: "library", label: "Library" },
  { id: "feeds", label: "Feeds" },
  { id: "orb", label: "Orb" },
];

interface SpaceTabsProps {
  value: Space;
  onChange: (space: Space) => void;
}

// The four places the app keeps things, as tabs in the top bar: the five
// screens, what's been made for them, the live numbers, and the orb
// itself. Arrow keys move between them, as a tab list's should.
export function SpaceTabs({ value, onChange }: SpaceTabsProps) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const at = SPACES.findIndex((s) => s.id === value);
    const next = SPACES[(at + step + SPACES.length) % SPACES.length];
    onChange(next.id);
    refs.current[SPACES.indexOf(next)]?.focus();
  }

  return (
    <div className="space-tabs" role="tablist" aria-label="Spaces" onKeyDown={handleKeyDown}>
      {SPACES.map((s, i) => (
        <button
          key={s.id}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="tab"
          id={`space-tab-${s.id}`}
          aria-selected={s.id === value}
          aria-controls={`space-${s.id}`}
          tabIndex={s.id === value ? 0 : -1}
          className="space-tab"
          onClick={() => onChange(s.id)}
        >
          {s.label}
        </button>
      ))}
    </div>
  );
}
