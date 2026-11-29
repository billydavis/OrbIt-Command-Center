import { useEffect, useRef, useState, type ReactNode } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { openUrl } from "@tauri-apps/plugin-opener";
import appIcon from "../../assets/app-icon.png";
import { dataFolder, openDataFolder } from "../../lib/tauriCommands";
import { useDeviceStore } from "../../stores/deviceStore";

// About: which build of the app this is, the connected orb's firmware, where
// the source is, the licence, and where the app keeps its data. Everyone
// builds from source, so the commit is what pins a build down; "Copy
// details" puts the lot on the clipboard for a GitHub issue (nothing is
// sent anywhere).

const REPOS = {
  app: "https://github.com/billydavis/OrbIt-Command-Center",
  firmware: "https://github.com/billydavis/orbit-station",
  infoOrbs: "https://github.com/brettdottech/info-orbs",
  licence: "https://www.gnu.org/licenses/agpl-3.0.html",
};

/** "29 Nov 2026, 14:02", in the PC's own time. */
function when(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** "Windows", "macOS", "Linux": enough for a bug report. */
function osName(): string {
  const ua = navigator.userAgent;
  if (/Windows/i.test(ua)) return "Windows";
  if (/Mac OS X|Macintosh/i.test(ua)) return "macOS";
  if (/Linux/i.test(ua)) return "Linux";
  return navigator.platform || "unknown";
}

function Link({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      onClick={(e) => {
        e.preventDefault();
        void openUrl(href);
      }}
    >
      {children}
    </a>
  );
}

export function AboutDialog({ onClose }: { onClose: () => void }) {
  const [version, setVersion] = useState<string | null>(null);
  const [folder, setFolder] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const connected = useDeviceStore((s) => s.status === "connected");
  const host = useDeviceStore((s) => s.host);
  const system = useDeviceStore((s) => s.system);
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    void getVersion().then(setVersion).catch(() => setVersion("unknown"));
    void dataFolder().then(setFolder).catch(() => setFolder(null));
    closeButton.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const orb = connected && system ? system : null;
  const firmwareName = orb?.firmware ?? (orb ? "info-orbs" : null);

  async function copyDetails() {
    const lines = [
      `OrbIt Command Center ${version ?? "?"} (build ${__BUILD_COMMIT__}, ${__BUILD_TIME__})`,
      `OS: ${osName()}`,
      orb
        ? `Orb: ${firmwareName}, firmware ${orb.firmwareCommit ?? "commit not reported"}, built ${orb.firmwareBuilt}`
        : "Orb: not connected",
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Couldn't reach the clipboard.");
    }
  }

  return (
    <>
      <div className="dialog-scrim" onClick={onClose} aria-hidden="true" />
      <div className="dialog about" role="dialog" aria-modal="true" aria-labelledby="about-title">
        <div className="about-head">
          <img src={appIcon} alt="" className="about-icon" />
          <div>
            <h2 id="about-title">OrbIt Command Center</h2>
            <p className="about-version">
              Version {version ?? "…"}
              <span className="field-hint-inline">
                {" "}
                · build <span className="mono-num">{__BUILD_COMMIT__}</span>, {when(__BUILD_TIME__)}
              </span>
            </p>
          </div>
        </div>
        <p className="field-hint about-blurb">
          One desktop app to set what the five round screens of an Orbit Station or info-orbs device show, edit them
          live, and save layouts.
        </p>

        <section className="about-section" aria-labelledby="about-orb">
          <h3 id="about-orb">Connected orb</h3>
          {orb ? (
            <>
              <p className="about-line">
                {firmwareName} at <span className="mono-num">{host}</span>
              </p>
              <p className="field-hint">
                Firmware {orb.firmwareCommit ? <span className="mono-num">{orb.firmwareCommit}</span> : null}
                {orb.firmwareCommit ? ", built " : "built "}
                {orb.firmwareBuilt}
              </p>
              {host && (
                <p className="about-line">
                  <Link href={`http://${host}/`}>Open the orb's own page</Link>
                </p>
              )}
            </>
          ) : (
            <p className="field-hint">{connected ? "Its firmware doesn't say what it is." : "None connected."}</p>
          )}
        </section>

        <section className="about-section" aria-labelledby="about-source">
          <h3 id="about-source">Source</h3>
          <ul className="about-links">
            <li>
              <Link href={REPOS.app}>OrbIt Command Center</Link> <span className="field-hint-inline">this app</span>
            </li>
            <li>
              <Link href={REPOS.firmware}>Orbit Station</Link>{" "}
              <span className="field-hint-inline">firmware for the five-screen board</span>
            </li>
            <li>
              Both grew from <Link href={REPOS.infoOrbs}>info-orbs</Link> by brettdottech.
            </li>
          </ul>
          <p className="field-hint">
            Free software under the <Link href={REPOS.licence}>GNU AGPL-3.0</Link>.
          </p>
        </section>

        <section className="about-section" aria-labelledby="about-data">
          <h3 id="about-data">Your data</h3>
          <p className="field-hint">Pictures and the files they were made from, profiles and clock faces are kept here:</p>
          <div className="about-folder">
            <span className="mono-num about-path">{folder ?? "…"}</span>
            <button type="button" onClick={() => void openDataFolder().catch((e) => setError(String(e)))}>
              Open folder
            </button>
          </div>
        </section>

        {error && <p className="field-error">{error}</p>}
        <div className="button-row about-actions">
          <button type="button" onClick={() => void copyDetails()}>
            {copied ? "Copied" : "Copy details"}
          </button>
          <button ref={closeButton} type="button" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </>
  );
}
