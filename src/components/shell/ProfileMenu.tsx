import { useEffect, useRef, useState } from "react";
import { useProfilesStore } from "../../stores/profilesStore";
import { ProfileList } from "../profiles/ProfileList";

interface ProfileMenuProps {
  onApplied: () => void;
}

// Profiles in the top bar: a button naming the profile the screens match,
// and a panel under it with every saved profile (apply, update, rename,
// delete) and saving the current layout as a new one. It stays open while
// one is applied, so the result can be seen beside it; Escape or a click
// outside closes it.
export function ProfileMenu({ onApplied }: ProfileMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const activeName = useProfilesStore((s) => s.profiles.find((p) => p.id === s.activeId)?.name ?? null);

  useEffect(() => {
    if (!open) return;
    function handlePointer(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", handlePointer);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("pointerdown", handlePointer);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  return (
    <div className="profile-menu" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="profile-menu-trigger"
        aria-expanded={open}
        aria-controls="profile-menu-panel"
        onClick={() => setOpen((o) => !o)}
      >
        <span className="profile-menu-trigger-label">Profile</span>
        <span className="profile-menu-trigger-name">{activeName ?? "No profile"}</span>
        <svg viewBox="0 0 12 8" aria-hidden="true">
          <path d="M1 1l5 5 5-5" />
        </svg>
      </button>
      <div id="profile-menu-panel" className="profile-menu-panel" hidden={!open}>
        <ProfileList onApplied={onApplied} />
      </div>
    </div>
  );
}
