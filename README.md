<div align="center">
  <img src="src-tauri/icons/icon.png" alt="OrbIt Command Center" width="120" />

  <h1>OrbIt Command Center</h1>

  <p>Five round screens on an <a href="https://github.com/billydavis/orbit-station">Orbit Station</a> or <a href="https://github.com/brettdottech/info-orbs">info-orbs</a> orb,<br><strong>one desktop app to assign, live-edit, and save layouts for all of them</strong><br>— clock faces, photos, drawings, weather, a stock ticker, countdowns, or your own live system stats.</p>

  <p>
    <img src="https://img.shields.io/badge/Tauri-2-FFC131?logo=tauri&logoColor=white" />
    <img src="https://img.shields.io/badge/Rust-stable-000000?logo=rust&logoColor=white" />
    <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white" />
    <img src="https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white" />
    <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-2f5fb0" />
    <img src="https://img.shields.io/badge/license-AGPL--3.0-green" />
  </p>
</div>

A Tauri desktop app (Rust backend, React/TypeScript frontend) that drives the
[`orbit-api`](docs/orbit-api.md) REST surface exposed by
[Orbit Station](https://github.com/billydavis/orbit-station) firmware and by the `OrbItWidget` fork of info-orbs —
a visual designer for the orb's 5 screens, a library of pictures, drawings
and clock faces to put on them, local named profiles you can flip between,
and a tray-resident background service that pushes live CPU/GPU/RAM stats
(and anything else on your PC) to a screen automatically.

<p align="center">
  <img src="OrbitCommandCenter.webp" alt="OrbIt Command Center in dark mode, connected to an orb: tabs for Screens, Library, Feeds and Orb along the top beside the profile menu; five round screens hung in a row (system monitor, a photo, an analog clock, Claude usage, a custom drawing), each over a small label saying what it shows; the analog clock picked, with the Library's clock faces on a strip under the screens and the clock's settings in a panel on the right" width="720" />
</p>

## Works with

- **[Orbit Station](https://github.com/billydavis/orbit-station)**, ESP32-S3 firmware for the orb and the one this
  app grows with. It has everything here: photos and GIFs, custom clock
  faces, Makapix pixel art, Giphy GIFs, and Claude plan usage on top of the controls
  below.
- **`OrbItWidget`**, a custom fork of
  [info-orbs](https://github.com/brettdottech/info-orbs) for the classic
  ESP32 board. It isn't (yet) part of upstream info-orbs, or in a state to
  submit there, so stock info-orbs firmware won't connect. On this firmware
  the app also offers the orb's own three buttons.

The app asks the orb what its firmware can do and only offers that: a
control or feature the board doesn't report doesn't appear.

> **Status:** actively developed, works against real hardware, not yet
> feature-complete — see [Roadmap](#roadmap).

## Run it

Requires [Node.js](https://nodejs.org/) 18+ and a
[Rust toolchain](https://www.rust-lang.org/tools/install) (stable). Tauri's
own platform prerequisites apply — see the
[Tauri prerequisites guide](https://tauri.app/start/prerequisites/) if
`npm run tauri dev` fails to build (Windows needs the WebView2 runtime and
the MSVC build tools, Linux needs the WebKitGTK dev packages, etc).

```bash
npm install
npm run tauri dev
```

The connect screen scans your network over mDNS and lists every orb running
Orbit Station or the OrbIt widget — click one to connect. Discovery needs firmware with the core
web service (it advertises `_http._tcp` with an `orbit` TXT record); Windows may
ask you to allow the app through the firewall the first time it scans. If your
orb doesn't show up, enter its IP or its `.local` hostname
(`orbit-station-XX.local` or `info-orbs-XX.local`) manually.

To build an installable binary instead:

```bash
npm run tauri build
```

The installer lands in `src-tauri/target/release/bundle/`.

## How it works

The device has 5 physical round screens, each independently assigned a
**control** (`time`, `analogClock`, `gauge`, `sysMonitor`, `weather`,
`ticker`, `custom`, `screensaver`, `countdown`, or `blank`) with its own
`params`. The full contract is documented in [`docs/orbit-api.md`](docs/orbit-api.md); this app is one client of it.
Orbit Station adds
`makapix` (pixel art), `claudeUsage` (Claude plan usage), `picture` (your
own photos and GIFs) and `giphy` (GIFs from Giphy), plus clock face files for `analogClock`; the app offers
each only to a board that reports it.

| Piece | Purpose |
| ----- | ------- |
| Screens | The five screens hung in a row, each over a label naming what it shows and where from (a drawing, a clock face, a feed, a place). Pick one to see what it shows (**Change** opens every control, grouped Clocks / Data / Media / Other) and its settings; the strip under the screens holds the Library items that fit it, one click to put one on. A hollow orange mark means changed and not applied yet; **Apply layout** sends everything at once |
| Library | Pictures, drawings and clock faces, each shown with the screens it's on. Pick one to rename, crop or edit it, delete it, or put it on a screen |
| Profiles | Save the current 5-screen layout under a name, stored locally (`profiles.json` in the app's data dir), and re-apply it later in one click, from the **Profile** menu in the top bar |
| Tray flyout | A small panel that opens beside the tray icon on a click, for a quick change without the full window: apply a profile, pick a screen, change what it shows, **Apply layout**. Opening an editor there brings up the full window with it. Double-click the icon for the full window |
| Countdown | Action-driven (set/pause/resume/restart/stop) rather than a saved config, so it gets its own always-live panel instead of going through Apply layout |
| sysMonitor loop | A background task (Rust, ~5s interval) reads local CPU/RAM via `sysinfo` and GPU stats via `nvidia-smi` (best-effort, NVIDIA-only) and pushes them to whichever screen is assigned `sysMonitor` — keeps running from the system tray even with the window closed |
| Feeds | The **Feeds** tab: named live numbers a `gauge` can follow instead of a typed-in value: the CPU/RAM/GPU readings one by one (`sys.cpu`, ...), plus anything another app on this PC posts to `http://127.0.0.1:47800/feeds/{name}` — see [`docs/feeds-api.md`](docs/feeds-api.md). A `claudeUsage` screen follows four at once (`claude.session`, `claude.week` and their reset times), which Claude Code's status line can publish; reset times read as a countdown ("2h 41m"). The app pushes each bound screen its feeds' latest values, at most once a second |
| Clock faces | A builder for `analogClock` faces (dial, numerals, hands, colours, a photo behind) on Orbit Station, saved in the app (`clock-faces.json`) and uploaded to the screen that uses one on Apply |
| Pictures | A picture library: drop photos or GIFs (JPEG, PNG, GIF, WebP, BMP) and each is made into the 240x240 file the board takes, a GIF kept animated and thinned to fit in 1 MB. A Pictures screen shows one or a slideshow. Apply asks the orb which it already holds and sends only the rest, and the picture form warns when they won't fit in the orb's room |
| Cropper | Adding one picture opens it, as does **Crop…** in a picture's details: drag and zoom the original under a round window the screen's shape, zoomed out as far as the whole picture with black around it. The original is kept, so a picture can be cropped again without losing quality; the re-cropped one replaces the old everywhere, saved profiles included |
| Drawings | An editor for `custom` screens: text, rectangles, circles, lines, triangles and arcs on the round screen, dragged into place or set exactly, in the colours and fonts the board has, with undo and a Source view to type or paste the JSON. Saved in the app (`drawings.json`); a Custom screen gets a copy of the one picked, sent on Apply, and its raw JSON stays under Advanced |
| About | From the app menu: the version and the build's git commit and date, the connected orb's firmware and commit, links to both repos, the licence, the data folder, and **Copy details** for a bug report |
| Orb | The **Orb** tab: what the orb has on its screens now, how it's doing (uptime, memory, Wi-Fi), its firmware, what it can show, and on info-orbs its three buttons |
| Appearance | From the app menu: light, dark or the system's, and an accent (Oak, Slate, Sage, Plum, Graphite or Cyan) that colours the strip under the screens, the selected screen and the active tab |
| Reconnect handling | Any failed request that means the device dropped off the network (not just a rejected one) drops the app back to the connect screen instead of silently going stale |

All state the device itself needs to keep across reboots lives on the
device (`docs/orbit-api.md`'s own NVS persistence) — this app never assumes
it's the only client and always treats a fresh `GET /screens` as the source
of truth.

## Files

- `src-tauri/src/device/` — the `orbit-api` HTTP client (`client.rs`), wire
  types (`model.rs`), and error mapping (`error.rs`); unit-tested against
  the documented request/response shapes
- `src-tauri/src/sysmonitor/` — the background push loop (`task.rs`), CPU/RAM
  collection (`collector.rs`), and best-effort GPU stats (`gpu.rs`)
- `src-tauri/src/feeds/` — the feed table (`registry.rs`), the local ingest
  endpoint (`server.rs`), screen-to-feed bindings (`bindings.rs`), and the
  loop that pushes bound screens their values (`pusher.rs`)
- `src-tauri/src/claude_usage/` — checking Claude plan usage with the Claude
  sign-in on this PC (`api.rs`) on a backoff schedule (`schedule.rs`), and
  publishing it as the `claude.*` feeds
- `src-tauri/src/persistence/` — local profile, clock face and drawing
  storage (`profiles.rs`, `clock_faces.rs`, `drawings.rs`), atomic JSON
  read/write (`store.rs`)
- `src-tauri/src/pictures/` — making the board's picture file from any
  picture and crop (`prepare.rs`), and the library with the originals it was
  made from (`library.rs`)
- `src-tauri/src/tray/` — tray icon, menu, and close-to-tray window behavior
- `src-tauri/src/commands.rs`, `state.rs` — the Tauri command surface and
  shared app state
- `src/components/shell/` — the top bar's tabs, profile menu, and the
  header of the full-window editors
- `src/components/designer/` — the 5-screen row and its labels, the
  per-screen settings, and the control picker
- `src/components/screens/` — the shelf under the screens
- `src/components/library/` — the Library tab
- `src/components/spaces/` — the Orb tab, and the "on the orb / not applied"
  marks and screen picker the Library and Feeds share
- `src/components/control-forms/` — one form per control type, registered in
  `index.ts`
- `src/components/profiles/` — save/list/apply/delete UI for local profiles
- `src/stores/` — Zustand stores: `deviceStore` (connection state),
  `layoutDraftStore` (live vs. unsaved-draft per screen), `profilesStore`,
  `picturesStore` (the library and the cropper), `themeStore` (light/dark and
  the accent)
- `src/components/feeds/` — the Feeds tab, the connect screen's feeds
  drawer, and the tray flyout's feed list
- `src/components/clockfaces/` — the clock face builder
- `src/components/drawings/` — the drawing editor and the view
  that draws one (`src/lib/drawing.ts` is the shapes as the board takes them)
- `src/components/pictures/` — picture thumbnails, adding files, and the
  cropper
- `src/components/settings/` — the app menu (`SettingsMenu.tsx`) and About
- `src/styles/gallery.css` — the look (laid over `src/App.css`); `DESIGN.md`
  describes it
- `src/lib/editorHandoff.ts` — opening the full window's editors from the
  tray flyout
- `src/dev/mockTauri.ts` — for UI work only: `npm run dev`, then open
  `http://localhost:1420/?mock` in a browser for a pretend orb (never in a
  build)
- `src/lib/pictureSync.ts` — sending a layout's pictures to the orb on Apply
- `docs/orbit-api.md` — the REST API spec this app implements against
- `docs/feeds-api.md` — the local endpoint other apps push feeds to
- `examples/` — example feed publishers: `random-feed.ps1` (a number that
  drifts up and down; the one to copy from), `fps-feed.ps1` (the
  foreground program's frame rate, via PresentMon) and
  `claude-usage-statusline.ps1` (a Claude Code status line that publishes
  your plan usage for a `claudeUsage` screen)

## Roadmap

Not in v1, in roughly the order they'd get picked up:

- Multiple saved devices
- Scheduling/automation for switching profiles
- MCP hooks so an AI assistant can drive screen content directly

## License

[GNU AGPLv3](LICENSE) — matches the license
[info-orbs](https://github.com/brettdottech/info-orbs) itself uses. The
Archivo font in `src/assets/fonts/` is under the SIL Open Font License
([`OFL.txt`](src/assets/fonts/OFL.txt)).
