import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import {
  CLAUDE_USAGE_FEEDS,
  CLAUDE_USAGE_STYLES,
  claudeUsageParamsSchema,
  type ClaudeUsageReading,
  type ClaudeUsageStyle,
} from "../../lib/controlSchemas";
import type { ClaudeUsageStatus, Feed } from "../../lib/types";
import { checkClaudeUsageNow } from "../../lib/tauriCommands";
import { useClaudeUsageStore } from "../../stores/claudeUsageStore";
import { useFeedsStore } from "../../stores/feedsStore";
import { useEmitOnChange } from "./useEmitOnChange";
import type { ControlFormProps } from "./types";
import { untilLabel } from "../../lib/feedFormat";

// See TimeForm.tsx for why this uses the schema's input type.
type FormValues = z.input<typeof claudeUsageParamsSchema>;

const STYLE_LABELS: Record<ClaudeUsageStyle, string> = {
  pace: "Pace (bars, with how far through each window you are)",
  orbit: "Orbit (two rings with planets)",
  tanks: "Twin tanks (two tanks of liquid)",
};

const READINGS: { param: ClaudeUsageReading; label: string; time: boolean }[] = [
  { param: "session", label: "Session used", time: false },
  { param: "week", label: "Week used", time: false },
  { param: "sessionResetsAt", label: "Session resets", time: true },
  { param: "weekResetsAt", label: "Week resets", time: true },
];

function readingLabel(feed: Feed | undefined, time: boolean): string {
  if (!feed) return "—";
  return time ? untilLabel(feed.value) : `${Math.round(feed.value)}%`;
}

// Claude plan usage: Orbit Station's own control, offered only when the
// board reports it. Its only settings are how it looks; the readings always
// come from the claude.* feeds (bound on the Rust side, see built_in in
// src-tauri/src/feeds/bindings.rs), so they're shown here, not chosen.
export function ClaudeUsageForm({ initialParams, onChange }: ControlFormProps) {
  const { register, watch } = useForm<FormValues>({
    resolver: zodResolver(claudeUsageParamsSchema),
    defaultValues: {
      style: CLAUDE_USAGE_STYLES.includes(initialParams.style as ClaudeUsageStyle)
        ? (initialParams.style as ClaudeUsageStyle)
        : "pace",
      animate: initialParams.animate !== false,
    },
  });
  const feeds = useFeedsStore((s) => s.feeds);

  const values = watch();
  useEmitOnChange({ style: values.style, animate: values.animate }, onChange);

  const publishing = READINGS.some(({ param }) => feeds.some((f) => f.id === CLAUDE_USAGE_FEEDS[param]));

  return (
    <div className="control-form">
      <label className="field">
        Style
        <select {...register("style")}>
          {CLAUDE_USAGE_STYLES.map((style) => (
            <option key={style} value={style}>
              {STYLE_LABELS[style]}
            </option>
          ))}
        </select>
      </label>
      <label className="field-checkbox">
        <input type="checkbox" {...register("animate")} /> Animate while usage is changing
      </label>

      <div className="field-row">
        {READINGS.slice(0, 2).map(({ param, label, time }) => (
          <Reading key={param} param={param} label={label} time={time} feeds={feeds} />
        ))}
      </div>
      <div className="field-row">
        {READINGS.slice(2).map(({ param, label, time }) => (
          <Reading key={param} param={param} label={label} time={time} feeds={feeds} />
        ))}
      </div>

      <UsageChecks />

      {publishing ? (
        <p className="field-hint">
          From the claude.* feeds. Readings aren't saved on the orb: after it restarts, the app
          sends them again as soon as the orb is back.
        </p>
      ) : (
        <p className="field-hint">
          Nothing is publishing the claude.* feeds yet. Turn on the check above, or use Claude
          Code's status line (examples/claude-usage-statusline.ps1). Until then the screen says it's
          waiting for data.
        </p>
      )}
    </div>
  );
}

function clockTime(ms: number): string {
  return new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function statusLine(status: ClaudeUsageStatus | null): string {
  if (!status || status.state === "off") return "Starting…";
  const next = status.nextCheckAt ? ` Next check at ${clockTime(status.nextCheckAt)}.` : "";
  switch (status.state) {
    case "checking":
      return "Checking…";
    case "ok":
      return `Checked at ${clockTime(status.lastCheckedAt ?? Date.now())}.${next}`;
    case "waiting":
    case "error":
      return `${status.message ?? "The last check didn't work."}${next}`;
  }
}

// The app's own usage checks (src-tauri/src/claude_usage): the setting is
// app-wide, not part of this screen, so it's kept out of the form values.
function UsageChecks() {
  const enabled = useClaudeUsageStore((s) => s.checkEnabled);
  const setEnabled = useClaudeUsageStore((s) => s.setCheckEnabled);
  const status = useClaudeUsageStore((s) => s.status);

  return (
    <>
      <label className="field-checkbox">
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />{" "}
        Check usage with the Claude sign-in on this PC
      </label>
      {enabled && (
        <>
          <p className="field-hint" role="status">
            {statusLine(status)}
          </p>
          <div className="button-row">
            <button
              type="button"
              disabled={status?.state === "checking"}
              onClick={() => void checkClaudeUsageNow()}
            >
              Check now
            </button>
          </div>
          <p className="field-hint">
            Checks every minute while usage is changing, less often when it isn't (up to every 15
            minutes), and right after each reset. Works wherever you use Claude.
          </p>
        </>
      )}
    </>
  );
}

function Reading({
  param,
  label,
  time,
  feeds,
}: {
  param: ClaudeUsageReading;
  label: string;
  time: boolean;
  feeds: Feed[];
}) {
  const id = CLAUDE_USAGE_FEEDS[param];
  return (
    <label className="field">
      {label}
      <input
        className="mono-num"
        readOnly
        value={readingLabel(
          feeds.find((f) => f.id === id),
          time,
        )}
        title={`From the ${id} feed`}
      />
    </label>
  );
}
