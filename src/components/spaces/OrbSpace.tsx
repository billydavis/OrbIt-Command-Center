import { builtControls, builtEffects, hasButtons, listOf } from "../../lib/capabilities";
import { CONTROL_LABELS } from "../../lib/controlLabels";
import { formatBytes } from "../../lib/pictureSync";
import { formatBuildDate, formatKb, formatRssi, formatUptime, SIGNAL_BARS, signalQuality } from "../../lib/systemFormat";
import { CONTROL_TYPES, SCREEN_COUNT, type ControlType } from "../../lib/types";
import { useLayoutDraftStore } from "../../stores/layoutDraftStore";
import { ScreenPreview } from "../designer/ScreenPreview";
import { useDeviceStore } from "../../stores/deviceStore";
import { OrbButtons } from "../device/OrbButtons";

interface OrbSpaceProps {
  refreshing: boolean;
  onRefresh: () => void;
  onDisconnect: () => void;
}

// The orb itself rather than its screens, set out like the record a
// collection keeps for an object: how it's doing now, what it is, what its
// firmware can show, its own buttons (on firmware that takes presses from
// here), and reading its layout again or letting it go.
export function OrbSpace({ refreshing, onRefresh, onDisconnect }: OrbSpaceProps) {
  const host = useDeviceStore((s) => s.host);
  const system = useDeviceStore((s) => s.system);
  const unsupported = useDeviceStore((s) => s.systemUnsupported);
  const capabilities = useDeviceStore((s) => s.capabilities);
  const widget = useDeviceStore((s) => s.widget);
  const live = useLayoutDraftStore((s) => s.live);
  const showing = widget ?? system?.widget ?? null;
  const showingOther = !!showing && showing !== "OrbIt";

  const shows = builtControls(capabilities).filter((c) => c !== "blank");
  const leftOut = CONTROL_TYPES.filter((c) => c !== "blank" && !(shows as string[]).includes(c));
  const effects = builtEffects(capabilities);
  const quality = system ? signalQuality(system.rssi) : null;
  const name = system?.firmware ?? "info-orbs";

  return (
    <div className="orb-space">
      <div className="library-bar orb-bar">
        <h2 className="space-heading">{name}</h2>
        <p className="orb-bar-address">
          {system?.hostname ?? host} {system && <span className="mono-num">{system.ip}</span>}
        </p>
        <div className="orb-bar-actions">
          <button type="button" disabled={refreshing} onClick={onRefresh}>
            {refreshing ? "Reading…" : "Read the layout again"}
          </button>
          <button type="button" onClick={onDisconnect}>
            Disconnect
          </button>
        </div>
      </div>

      <div className="orb-record">
        <section className="orb-record-section orb-record-wide orb-portrait" aria-labelledby="orb-showing">
          <h3 id="orb-showing">On the orb</h3>
          <div className="orb-portrait-row">
            {Array.from({ length: SCREEN_COUNT }, (_, n) => {
              const slot = live[n];
              const control = (slot?.control ?? "blank") as ControlType;
              return (
                <figure key={n} className="orb-portrait-screen">
                  <span className="orb-portrait-disc">
                    <ScreenPreview control={control} params={slot?.params ?? {}} screen={n} />
                  </span>
                  <figcaption>
                    <span className="mono-num">{n}</span> {CONTROL_LABELS[control] ?? control}
                  </figcaption>
                </figure>
              );
            })}
          </div>
          <p className="field-hint">
            {showingOther
              ? `The orb is showing its ${showing} widget; these five are behind it, under OrbIt.`
              : "As the orb has them now. Changes waiting for Apply layout aren't shown here."}
          </p>
        </section>

        <section className="orb-record-section" aria-labelledby="orb-now">
          <h3 id="orb-now">Now</h3>
          {system ? (
            <dl className="orb-facts">
              <dt>Up for</dt>
              <dd className="mono-num">{formatUptime(system.uptimeSeconds)}</dd>
              <dt>Widget on now</dt>
              <dd>{widget ?? system.widget ?? "OrbIt"}</dd>
              <dt>Free memory</dt>
              <dd>
                <span className="mono-num">{formatKb(system.freeHeap)}</span>
                <span className="orb-facts-aside">
                  lowest since it started <span className="mono-num">{formatKb(system.minFreeHeap)}</span>
                </span>
              </dd>
              <dt>Wi-Fi</dt>
              <dd>
                <span className="orb-signal">
                  <span className="signal-bars" aria-hidden="true">
                    {[1, 2, 3, 4].map((n) => (
                      <span key={n} className={n <= SIGNAL_BARS[quality!] ? "signal-bar signal-bar-on" : "signal-bar"} />
                    ))}
                  </span>
                  {quality![0].toUpperCase() + quality!.slice(1)} on {system.ssid}
                </span>
                <span className="orb-facts-aside mono-num">{formatRssi(system.rssi)}</span>
              </dd>
            </dl>
          ) : (
            <p className="field-hint">
              {unsupported ? "This firmware doesn’t report how it's doing." : "Reading how it's doing…"}
            </p>
          )}
        </section>

        <section className="orb-record-section orb-record-right" aria-labelledby="orb-what">
          <h3 id="orb-what">What it is</h3>
          <dl className="orb-facts">
            <dt>Firmware</dt>
            <dd>{name}</dd>
            {system && (
              <>
                <dt>Built</dt>
                <dd>
                  {formatBuildDate(system.firmwareBuilt)}
                  {system.firmwareCommit && (
                    <span className="orb-facts-aside">
                      from <span className="mono-num">{system.firmwareCommit}</span>
                    </span>
                  )}
                </dd>
                <dt>Address</dt>
                <dd>
                  {system.hostname}
                  <span className="orb-facts-aside mono-num">{system.ip}</span>
                </dd>
                <dt>MAC</dt>
                <dd className="mono-num">{system.mac}</dd>
              </>
            )}
          </dl>
        </section>

        <section className="orb-record-section orb-record-wide" aria-labelledby="orb-shows">
          <h3 id="orb-shows">What it can show</h3>
          {capabilities ? (
            <>
              <ul className="orb-controls">
                {shows.map((c) => (
                  <li key={c}>{CONTROL_LABELS[c]}</li>
                ))}
              </ul>
              {leftOut.length > 0 && (
                <p className="field-hint">Built without {listOf(leftOut.map((c) => CONTROL_LABELS[c]))}.</p>
              )}
              <p className="field-hint">
                {[
                  effects.length > 0
                    ? `${effects.length} screensaver ${effects.length === 1 ? "effect" : "effects"}`
                    : null,
                  capabilities.clockFaces ? "clock face files" : null,
                  capabilities.pictures ? `pictures up to ${formatBytes(capabilities.pictures.maxBytes)} each` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </>
          ) : (
            <p className="field-hint">This firmware only says which controls it has when asked; reading…</p>
          )}
        </section>

        {hasButtons(system) && (
          <section className="orb-record-section orb-record-wide" aria-labelledby="orb-buttons-heading">
            <h3 id="orb-buttons-heading">Its buttons</h3>
            <OrbButtons />
          </section>
        )}
      </div>
    </div>
  );
}
