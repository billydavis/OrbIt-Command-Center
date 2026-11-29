import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import appIcon from "../../assets/app-icon.png";
import { AppearanceSettings } from "../theme/AppearanceSettings";
import { AboutDialog } from "./AboutDialog";

interface SettingsMenuProps {
  /** Refresh and Disconnect are only offered while a device is connected. */
  connected: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onDisconnect: () => void;
}

// Everything that isn't the layout itself, behind the app's own icon at the
// start of the header (where a Windows title bar keeps its window menu):
// the two connection actions, appearance, and About. Appearance opens
// in this same panel rather than a modal — its changes apply instantly, and
// the point is to watch the app behind it change. About is read and closed,
// so it's a dialog.
export function SettingsMenu({ connected, refreshing, onRefresh, onDisconnect }: SettingsMenuProps) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"menu" | "appearance">("menu");
  const [aboutOpen, setAboutOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  // A menu item (Disconnect, Refresh) closes the menu by unmounting it out
  // from under the click that's still focused on it — the trigger button,
  // which reopening-via-click never visibly focuses on its own, is left
  // holding keyboard focus, and the next unrelated key or paint can then
  // show its focus ring unprompted. Closing the menu always means "done
  // with this control" here, so blur it rather than leave that behind.
  useEffect(() => {
    if (!open) triggerRef.current?.blur();
  }, [open]);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  function toggle() {
    setView("menu");
    setOpen((o) => !o);
  }

  return (
    <div className="settings-menu" ref={containerRef}>
      <button
        ref={triggerRef}
        type="button"
        className="settings-menu-trigger"
        aria-label="Menu"
        title="Menu"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={toggle}
      >
        <img src={appIcon} alt="" />
      </button>

      {open && view === "menu" && (
        <div className="settings-menu-panel" role="menu" aria-label="Settings">
          {connected && (
            <>
              <button
                type="button"
                role="menuitem"
                disabled={refreshing}
                onClick={() => {
                  setOpen(false);
                  onRefresh();
                }}
              >
                {refreshing ? "Refreshing…" : "Refresh from orb"}
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onDisconnect();
                }}
              >
                Disconnect
              </button>
              <hr className="settings-menu-divider" />
            </>
          )}
          <button type="button" role="menuitem" onClick={() => setView("appearance")}>
            Appearance…
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              setAboutOpen(true);
            }}
          >
            About…
          </button>
        </div>
      )}

      {open && view === "appearance" && (
        <div className="settings-menu-panel theme-control-panel" role="dialog" aria-label="Appearance">
          <button type="button" className="settings-menu-back" onClick={() => setView("menu")}>
            ‹ Settings
          </button>
          <AppearanceSettings />
        </div>
      )}

      {aboutOpen && createPortal(<AboutDialog onClose={() => setAboutOpen(false)} />, document.body)}
    </div>
  );
}
