# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

A Tauri 2 desktop app (Windows/macOS/Linux) whose UI is a React webview, so
its design language is web, not native OS. It has two windows: the full
window and a small tray flyout beside the tray icon.

## Users

Primarily the author, at their own desk, running it beside an orb they
built. The repo is public (AGPL-3.0), so other people who build the hardware
and flash the firmware themselves can use it too, but they are not a target
audience the app is shaped around.

Whoever uses it is an owner-operator of a five-round-screen orb, dipping in
while doing other work: change what a screen shows, tweak a field, flip to a
saved profile, check that the live data is still flowing. Technical enough to
run `npm run tauri dev`, find a device's IP, and read JSON and error states;
not a general consumer.

## Product Purpose

A single-pane control surface for the orb's five screens: assign a control
per screen (clock, analog clock, weather, gauge, sysMonitor, ticker,
countdown, custom drawing, pictures, pixel art, Claude usage, etc.), edit
its params, see what's dirty vs. applied, and push the whole layout in one
action. Also manages named local profiles, a clock face builder, a drawing
editor, a picture library with a round cropper, and background loops that
keep pushing live data from the tray.

Success looks like: the operator always knows the live device state at a
glance, never loses unsaved edits silently, and can recover cleanly when the
device drops off the network.

## Positioning

Two things together, neither of which the board's own UI or a phone app can
offer:

- **The PC is the data source.** The app lives on the computer beside the
  orb, so it can feed it local live data (CPU/RAM/GPU, named feeds other
  apps post to `127.0.0.1:47800`, Claude plan usage) and keep pushing from
  the tray with the window closed.
- **The full designer.** It is the rich editor the board cannot host:
  drawings, clock faces, cropped photos and GIFs, and whole-layout profiles.

## Operating Context

- Two firmwares: **Orbit Station** (ESP32-S3, repo `orbit-station`) is the
  board being built forward; **info-orbs** (`OrbItWidget` fork, classic
  ESP32) is maintenance-only and just needs to keep working.
- Discovery over mDNS (`_http._tcp` with an `orbit` TXT record), or a typed
  IP / `info-orbs-XX.local` hostname.
- The device is the source of truth: a fresh `GET /screens` wins over
  anything cached, and the app never assumes it is the only client. Device
  state persists in the board's NVS.
- Contracts: [`docs/orbit-api.md`](docs/orbit-api.md) (the device REST API)
  and [`docs/feeds-api.md`](docs/feeds-api.md) (the local feed endpoint).
- Long-running use from the system tray; the flyout is for quick changes
  without opening the full window.

## Capabilities and Constraints

- Features the board doesn't report are hidden, not shown broken: the app
  gates controls (`makapix`, `claudeUsage`, `picture`, `giphy`, clock face files) on
  the capabilities the board reports.
- Design for Orbit Station first; keep info-orbs working, but don't let its
  limits block an Orbit Station feature.
- Countdown is action-driven (set/pause/resume/restart/stop) and live, not
  part of Apply Layout.
- Screens are 240x240 and round; pictures are fitted to that and a GIF must
  fit in 1 MB.
- GPU stats are best-effort and NVIDIA-only (`nvidia-smi`).
- Local data lives in the app's data dir: `profiles.json`,
  `clock-faces.json`, `drawings.json`, and the picture library.
- Roadmap, undecided in detail: multiple saved devices, scheduled profile
  switching, MCP hooks so an AI assistant can drive screen content.

## Brand Personality

Precise and technical. An instrument panel, not an admin dashboard: dense,
legible, honest about live device/connection state, minimal ornamentation.
Confidence comes from clarity and correctness, not visual flourish.

## Anti-references

Not a generic SaaS dashboard (no hero-metric tiles, gradient accents,
glassmorphism, cheerful corporate admin-panel polish). Not a toylike
consumer smart-home app (no rounded-bubbly cartoonish IoT aesthetic). This
drives physical hardware; it should read as a control surface, not a
marketing-flavored settings screen.

## Design Principles

- Reflect live device truth, not cached assumptions: state (connected,
  dirty, applied, error) is always visible and always correct, since a
  fresh `GET /screens` is the app's own source of truth.
- Instrument-panel density over dashboard whitespace: prioritize legibility
  and information density appropriate to a technical operator, not
  marketing-style breathing room.
- No silent failure: connection loss, dropped requests, and unsaved edits
  are always surfaced, never allowed to go stale quietly.
- Round screens are the product's visual anchor: the five circular tiles
  are the one deliberate physical/playful element in an otherwise precise,
  technical interface — don't compete with them decoratively elsewhere.
- Function over flourish: forms, statuses, and controls should feel like a
  well-made technical tool, not a consumer app performing simplicity.

## Evidence on Hand

- `OrbitCommandCenter.webp`: a real screenshot of the app connected to an orb (the status bar cropped off: it shows the Wi-Fi network's name).
- `src-tauri/icons/icon.png`: the app icon.
- `examples/`: working feed publishers (`random-feed.ps1`, `fps-feed.ps1`,
  `claude-usage-statusline.ps1`).
- No user base, testimonials, download numbers, or hardware photos exist.
  Don't invent any.

## Product Principles

- **Built for one desk first.** Shape features around the author's real use;
  being public is a bonus, not a brief. Don't add onboarding or polish aimed
  at a mass audience that isn't there.
- **The PC earns its place.** Prefer features that only a computer-side app
  can do: live local data, rich editing, background pushing.
- **Orbit Station leads; info-orbs keeps up.** New features target Orbit
  Station and are gated by capability, not held back to the older board.
- **The device is the truth.** Read from the board, surface every failure,
  and never let a stale or unsaved state pass as current.

## Accessibility & Inclusion

Standard best-effort: WCAG AA contrast, respect `prefers-reduced-motion`,
full keyboard navigability for forms and controls. No specific additional
requirement stated.
