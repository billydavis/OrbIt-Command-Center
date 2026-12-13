import { useEffect } from "react";
import { getScreens } from "../lib/tauriCommands";
import { isCurrentConnection, useDeviceStore } from "../stores/deviceStore";
import { useLayoutDraftStore } from "../stores/layoutDraftStore";

// About how often a giphy or makapix screen moves on is a minute or two;
// this is often enough for the preview to follow without loading the orb.
const POLL_MS = 15_000;

/**
 * Keeps giphy and makapix previews on what the orb is showing now. Those
 * screens change by themselves, and the layout is otherwise only read on
 * connect, refresh and apply, so the previews would stay on whatever was up
 * then. While connected, the window is visible, and some screen runs one of
 * them, reads the screens every POLL_MS and takes only what they show (see
 * refreshShowing): settings and drafts are left alone.
 */
export function useShowingPoll() {
  const connected = useDeviceStore((s) => s.status === "connected");
  const wanted = useLayoutDraftStore((s) =>
    Object.values(s.live).some((slot) => slot.control === "giphy" || slot.control === "makapix"),
  );

  useEffect(() => {
    if (!connected || !wanted) return;
    let busy = false;
    const poll = async () => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      const generation = useDeviceStore.getState().generation;
      try {
        const screens = await getScreens();
        if (isCurrentConnection(generation)) useLayoutDraftStore.getState().refreshShowing(screens);
      } catch {
        // A missed read: the next one tries again, and a lost connection is
        // the heartbeat's to report.
      } finally {
        busy = false;
      }
    };
    const timer = setInterval(() => void poll(), POLL_MS);
    // Coming back to the window: catch up at once rather than wait.
    const onVisible = () => {
      if (document.visibilityState === "visible") void poll();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [connected, wanted]);
}
