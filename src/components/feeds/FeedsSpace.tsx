import { useEffect, useState } from "react";
import { controlBuilt } from "../../lib/capabilities";
import { boundFeeds } from "../../lib/feedBindings";
import { deleteFeed } from "../../lib/tauriCommands";
import { feedReading, isTimeFeed, momentLabel, untilLabel } from "../../lib/feedFormat";
import type { Feed } from "../../lib/types";
import { useDeviceStore } from "../../stores/deviceStore";
import { useFeedsStore } from "../../stores/feedsStore";
import { useLayoutDraftStore } from "../../stores/layoutDraftStore";
import { useToastStore } from "../../stores/toastStore";
import { HangOn, placement, Where, type Placement, type Slot } from "../spaces/placement";
import { gaugeFollowing } from "./gaugeFollowing";

interface FeedsSpaceProps {
  /** Shows one screen on the wall: where a feed goes after it's put on one. */
  onShowScreen: (screen: number) => void;
}

// A feed that hasn't been published for this long reads as quiet: its row
// dims, so a publisher that stopped doesn't look like a steady reading.
const QUIET_AFTER_MS = 60_000;

function formatValue(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2)));
}

function formatAge(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

const follows = (id: string) => (slot: Slot) => Object.values(boundFeeds(slot.params)).includes(id);

// Feeds: the live numbers this PC has for the screens, the app's own
// readings and whatever other apps post, as a list that keeps updating.
// The picked one has its details in the side room: its reading at full
// size, how fresh it is, putting it on a screen as a gauge that follows
// it, and how another app adds one of its own.
export function FeedsSpace({ onShowScreen }: FeedsSpaceProps) {
  const feeds = useFeedsStore((s) => s.feeds);
  const refresh = useFeedsStore((s) => s.refresh);
  const draft = useLayoutDraftStore((s) => s.draft);
  const live = useLayoutDraftStore((s) => s.live);
  const [now, setNow] = useState(() => Date.now());
  const [picked, setPicked] = useState<string | null>(null);

  useEffect(() => {
    void refresh();
    // Ages count up on their own: a feed gone quiet sends nothing to move it.
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(clock);
  }, [refresh]);

  // Screens following a feed this PC no longer has (its publisher stopped
  // and it was deleted, or it's from another computer): listed too, so a
  // gauge showing nothing isn't a mystery.
  const known = new Set(feeds.map((f) => f.id));
  const missing = [
    ...new Set(
      [...Object.values(draft), ...Object.values(live)].flatMap((slot) =>
        Object.values(boundFeeds(slot.params)).filter((id) => !known.has(id)),
      ),
    ),
  ].sort();

  const own = feeds.filter((f) => f.source === "builtin");
  const others = feeds.filter((f) => f.source === "external");
  const selected = feeds.find((f) => f.id === picked) ?? (picked && missing.includes(picked) ? null : feeds[0]) ?? null;
  const selectedMissing = picked && missing.includes(picked) ? picked : null;
  const placed = (id: string): Placement => placement(draft, live, follows(id));

  return (
    <div className="feeds-space">
      <div className="library-bar">
        <h2 className="space-heading">Feeds</h2>
        <p className="field-hint feeds-space-intro">
          Live numbers from this PC that a gauge can follow. The orb gets each one at most once a second.
        </p>
      </div>
      <div className="library-body">
        <div className="library-collection">
          <div className="feeds-list-wrap">
            <div className="feeds-list" role="listbox" aria-label="Feeds">
              <div className="feeds-list-head" aria-hidden="true">
                <span>Feed</span>
                <span className="feeds-list-num">Now</span>
                <span>Range</span>
                <span className="feeds-list-num">Age</span>
                <span>Screens</span>
              </div>
              {own.length > 0 && <h3 className="feeds-group">This PC</h3>}
              {own.map((feed) => (
                <FeedRow
                  key={feed.id}
                  feed={feed}
                  now={now}
                  selected={!selectedMissing && selected?.id === feed.id}
                  placed={placed(feed.id)}
                  onPick={() => setPicked(feed.id)}
                />
              ))}
              <h3 className="feeds-group">Other apps</h3>
              {others.length === 0 && (
                <p className="field-hint feeds-group-empty">
                  None yet. Another app on this PC adds one by posting a number, as shown beside the list.
                </p>
              )}
              {others.map((feed) => (
                <FeedRow
                  key={feed.id}
                  feed={feed}
                  now={now}
                  selected={!selectedMissing && selected?.id === feed.id}
                  placed={placed(feed.id)}
                  onPick={() => setPicked(feed.id)}
                />
              ))}
              {missing.length > 0 && <h3 className="feeds-group">Not publishing</h3>}
              {missing.map((id) => (
                <button
                  key={id}
                  type="button"
                  role="option"
                  aria-selected={selectedMissing === id}
                  className="feed-row feed-row-quiet"
                  onClick={() => setPicked(id)}
                >
                  <span className="feed-row-name">
                    <span className="feed-row-id">{id}</span>
                    <span className="feed-row-label">Nothing posts this any more</span>
                  </span>
                  <span className="feed-row-value mono-num">—</span>
                  <span className="feed-row-bar" aria-hidden="true" />
                  <span className="feed-row-age mono-num">—</span>
                  <span className="feed-row-where">
                    <Where placed={placed(id)} />
                  </span>
                </button>
              ))}
            </div>
          </div>
          <aside className="library-detail feeds-detail" aria-label="Details">
            {selectedMissing ? (
              <MissingDetail id={selectedMissing} placed={placed(selectedMissing)} />
            ) : selected ? (
              <FeedDetail
                key={selected.id}
                feed={selected}
                now={now}
                placed={placed(selected.id)}
                onShowScreen={onShowScreen}
                onDeleted={() => setPicked(null)}
              />
            ) : (
              <p className="field-hint">No feeds yet.</p>
            )}
            <AddYourOwn />
          </aside>
        </div>
      </div>
    </div>
  );
}

/** One feed as a row of the list: its name, the reading, the range, its age, and where it's shown. */
function FeedRow({
  feed,
  now,
  selected,
  placed,
  onPick,
}: {
  feed: Feed;
  now: number;
  selected: boolean;
  placed: Placement;
  onPick: () => void;
}) {
  const min = feed.min ?? 0;
  const max = feed.max ?? 100;
  const fraction = Math.max(0, Math.min(1, (feed.value - min) / (max - min || 1)));
  const quiet = now - feed.updatedAt > QUIET_AFTER_MS;
  const time = isTimeFeed(feed);
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      data-feed={feed.id}
      className={`feed-row${quiet ? " feed-row-quiet" : ""}`}
      onClick={() => {
        onPick();
        // Stacked (a narrow window), the details are under the list.
        requestAnimationFrame(() => {
          const detail = document.querySelector<HTMLElement>(".feeds-detail");
          if (detail && detail.getBoundingClientRect().top > window.innerHeight - 120) {
            detail.scrollIntoView({ block: "start", behavior: "smooth" });
          }
        });
      }}
    >
      <span className="feed-row-name">
        <span className="feed-row-id">{feed.id}</span>
        {time ? (
          <span className="feed-row-label">
            {feed.label ? `${feed.label}, ` : ""}at {momentLabel(feed.value, now)}
          </span>
        ) : (
          feed.label && <span className="feed-row-label">{feed.label}</span>
        )}
      </span>
      <span className="feed-row-value mono-num" title={time ? untilLabel(feed.value, now) : String(feed.value)}>
        {feedReading(feed, now)}
      </span>
      {/* A moment has no range to sit in: its bar column stays empty. */}
      <span className="feed-row-bar" aria-hidden="true" hidden={time}>
        <span style={{ width: `${fraction * 100}%` }} />
      </span>
      <span className="feed-row-age mono-num" title={quiet ? "Not updated for over a minute" : undefined}>
        {formatAge(now - feed.updatedAt)}
      </span>
      <span className="feed-row-where">
        <Where placed={placed} />
      </span>
    </button>
  );
}

function FeedDetail({
  feed,
  now,
  placed,
  onShowScreen,
  onDeleted,
}: {
  feed: Feed;
  now: number;
  placed: Placement;
  onShowScreen: (screen: number) => void;
  onDeleted: () => void;
}) {
  const draft = useLayoutDraftStore((s) => s.draft);
  const replaceDraftSlot = useLayoutDraftStore((s) => s.replaceDraftSlot);
  const refresh = useFeedsStore((s) => s.refresh);
  const showToast = useToastStore((s) => s.show);
  const canShow = useDeviceStore((s) => controlBuilt(s.capabilities, "gauge"));
  const age = now - feed.updatedAt;
  const quiet = age > QUIET_AFTER_MS;
  const min = feed.min ?? 0;
  const max = feed.max ?? 100;
  const fraction = Math.max(0, Math.min(1, (feed.value - min) / (max - min || 1)));
  const time = isTimeFeed(feed);

  async function handleDelete() {
    try {
      await deleteFeed(feed.id);
      await refresh();
      onDeleted();
    } catch (err) {
      showToast({ key: "feed-delete", tone: "alert", title: `Couldn't remove ${feed.id}`, detail: String(err) });
    }
  }

  return (
    <>
      <div className={`feed-reading${quiet ? " feed-reading-quiet" : ""}`}>
        <span className="feed-reading-id">{feed.id}</span>
        {/* Keyed on the value, so each new reading settles in. */}
        <span key={feed.value} className="feed-reading-value mono-num">
          {feedReading(feed, now)}
        </span>
        {time ? (
          <span className="feed-reading-label">
            {untilLabel(feed.value, now) === "passed" ? "Passed" : "Until"} {momentLabel(feed.value, now)}
            {feed.label ? ` (${feed.label})` : ""}
          </span>
        ) : (
          <>
            {feed.label && <span className="feed-reading-label">{feed.label}</span>}
            <span className="feed-reading-bar" aria-hidden="true">
              <span style={{ width: `${fraction * 100}%` }} />
            </span>
            <span className="feed-reading-range mono-num">
              <span>{formatValue(min)}</span>
              <span>{formatValue(max)}</span>
            </span>
          </>
        )}
      </div>
      <p className="library-facts">
        <span className={quiet ? "feed-quiet-note" : undefined}>
          {quiet
            ? `Quiet for ${formatAge(age)}: whatever posts it may have stopped.`
            : `Updated ${formatAge(age)} ago, ${feed.source === "builtin" ? "by this app" : "by another app"}.`}
        </span>
        <Where placed={placed} />
      </p>
      {time ? (
        <p className="field-hint">
          A time, not an amount, so a gauge can't show it.
          {feed.id.startsWith("claude.") ? " The Claude Usage screen counts down to it on its own." : ""}
        </p>
      ) : canShow ? (
        <HangOn
          idPrefix="feed"
          label="Show on a screen"
          placed={placed}
          what={feed.id}
          control="gauge"
          onHang={(n) => {
            replaceDraftSlot(n, gaugeFollowing(feed, draft[n]));
            onShowScreen(n);
          }}
        />
      ) : (
        <p className="field-hint">
          This orb's firmware was built without Gauge, which is what shows a feed on a screen.
        </p>
      )}
      {feed.source === "external" && (
        <div className="library-crop">
          <button type="button" onClick={() => void handleDelete()}>
            Remove from the list
          </button>
          <p className="field-hint">It comes back the next time the app posts it.</p>
        </div>
      )}
    </>
  );
}

function MissingDetail({ id, placed }: { id: string; placed: Placement }) {
  return (
    <>
      <div className="feed-reading feed-reading-quiet">
        <span className="feed-reading-id">{id}</span>
        <span className="feed-reading-value mono-num">—</span>
      </div>
      <p className="library-facts">
        <span className="feed-quiet-note">Nothing on this PC posts this feed any more.</span>
        <Where placed={placed} />
      </p>
      <p className="field-hint">
        Gauges following it keep their last value. Start whatever posted it again, or pick another feed in the
        screen's settings.
      </p>
    </>
  );
}

/** How another app on this PC adds a feed: the address, and an example to copy. */
function AddYourOwn() {
  const server = useFeedsStore((s) => s.server);
  const [copied, setCopied] = useState(false);
  const endpoint = server ? `http://127.0.0.1:${server.port}/feeds` : null;
  const example = endpoint ? `curl -H "Content-Type: application/json" -d 42 ${endpoint}/my.feed` : "";

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(example);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // No clipboard access: the example is still there to select by hand.
    }
  }

  return (
    <section className="feeds-own" aria-labelledby="feeds-own-heading">
      <h3 id="feeds-own-heading">Add your own</h3>
      {server?.listening && endpoint ? (
        <>
          <p className="field-hint">
            Any app on this PC can post a number to <span className="mono-num">{endpoint}/</span>
            <em>name</em>. It shows up here, ready for a gauge.
          </p>
          <code className="feeds-example">{example}</code>
          <button type="button" className="feeds-copy" onClick={() => void handleCopy()}>
            {copied ? "Copied" : "Copy example"}
          </button>
        </>
      ) : server?.error ? (
        <p className="field-error" role="alert">
          Other apps can't post feeds: {server.error}. Close whatever is using port {server.port} and restart the
          app.
        </p>
      ) : (
        <p className="field-hint">Starting the feed address…</p>
      )}
    </section>
  );
}
