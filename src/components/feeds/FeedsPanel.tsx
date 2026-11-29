import { boundFeed } from "../../lib/feedBindings";
import { gaugeFollowing } from "./gaugeFollowing";
import { isTimeFeed } from "../../lib/feedFormat";
import type { Feed } from "../../lib/types";
import { controlBuilt } from "../../lib/capabilities";
import { useDeviceStore } from "../../stores/deviceStore";
import { useFeedsStore } from "../../stores/feedsStore";
import { useLayoutDraftStore } from "../../stores/layoutDraftStore";

interface FeedsPanelProps {
  /** The screen a clicked feed is put on; null while none is selected. */
  screen: number | null;
}

function formatValue(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(1)));
}

// The tray flyout's feed list: every feed with its live value, and one
// click to put it on the selected screen. Ages, removing and the address
// other apps post to live in the full window's Feeds space (FeedsSpace.tsx).
export function FeedsPanel({ screen }: FeedsPanelProps) {
  const feeds = useFeedsStore((s) => s.feeds);
  const draft = useLayoutDraftStore((s) => (screen === null ? undefined : s.draft[screen]));
  const replaceDraftSlot = useLayoutDraftStore((s) => s.replaceDraftSlot);
  // A feed is shown on a gauge, which the orb's firmware may not have.
  const canShow = useDeviceStore((s) => controlBuilt(s.capabilities, "gauge"));

  // Makes the selected screen a gauge following `feed` — as a draft, like
  // any other edit, so it still goes to the orb through Apply Layout. A
  // screen that's already a gauge keeps its style and colors and only
  // changes what it follows.
  function showOnScreen(feed: Feed) {
    if (screen === null) return;
    replaceDraftSlot(screen, gaugeFollowing(feed, draft));
  }

  if (feeds.length === 0) {
    return <p className="field-hint">No feeds yet.</p>;
  }

  return (
    <>
      <ul className="feeds-panel">
        {feeds.filter((feed) => !isTimeFeed(feed)).map((feed) => {
          const min = feed.min ?? 0;
          const max = feed.max ?? 100;
          const fraction = Math.max(0, Math.min(1, (feed.value - min) / (max - min || 1)));
          const shown = draft?.control === "gauge" && boundFeed(draft.params, "value") === feed.id;
          return (
            <li key={feed.id}>
              <button
                type="button"
                className={`feeds-panel-row${shown ? " feeds-panel-row-shown" : ""}`}
                disabled={screen === null || !canShow}
                aria-pressed={shown}
                title={screen === null || !canShow ? feed.id : `Show ${feed.id} on screen ${screen}`}
                onClick={() => showOnScreen(feed)}
              >
                <span className="feeds-panel-id">{feed.id}</span>
                <span className="mono-num">{formatValue(feed.value)}</span>
                <span className="feeds-panel-bar" aria-hidden="true">
                  <span style={{ width: `${fraction * 100}%` }} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {!canShow ? (
        <p className="field-hint">
          This orb's firmware was built without Gauge, which is what shows a feed on a screen.
        </p>
      ) : (
        screen !== null && (
          <p className="field-hint">
            Click a feed to show it on screen <span className="mono-num">{screen}</span>.
          </p>
        )
      )}
    </>
  );
}
