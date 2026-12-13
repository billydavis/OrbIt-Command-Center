// Dev-only: lets the frontend run in a plain browser (`npm run dev`, then
// open http://localhost:1420/?mock) with a pretend Orbit Station behind it,
// so the UI can be looked at and screenshotted without the Tauri shell or a
// board. main.tsx loads this only in dev builds and only when there's no
// real Tauri runtime, so it never ships and never shadows the real backend.
//
// `?mock` connects straight away; `?mock=disconnected` stays on the connect
// screen; `&theme=dark|light` pins the theme for the visit.
import { emit } from "@tauri-apps/api/event";
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import type {
  Capabilities,
  Feed,
  LibraryPicture,
  Profile,
  SavedClockFace,
  SavedDrawing,
  ScreenSlot,
  SystemInfo,
} from "../lib/types";

const HOST = "192.168.4.56";
const HOSTNAME = "orbit-station-3f.local";
const now = Date.now();
// `&feedstates` dresses the feeds for screenshots of their states: screen 3
// a gauge the orb has following sys.cpu, screen 4 one following game.fps
// (which nothing posts), claude.week gone quiet; see also installTauriMock.
const FEED_STATES = new URLSearchParams(location.search).has("feedstates");

const status: Drawing = {
  background: "black",
  data: [
    { type: "circle", x: 120, y: 120, radius: 100, color: "darkgreen" },
    { type: "text", x: 120, y: 92, text: "BUILD", font: 4, size: 1, color: "lightgrey", alignment: "center" },
    { type: "text", x: 120, y: 132, text: "OK", font: 4, size: 2, color: "greenyellow", alignment: "center" },
  ],
};
interface Drawing {
  background: string;
  data: Record<string, unknown>[];
}

const gauge = (feed: string, label: string) => ({ value: 0, min: 0, max: 100, style: "ring", label, $bind: { value: feed } });

let screens: ScreenSlot[] = [
  { screen: 0, control: "sysMonitor", params: {}, updatedAt: now - 9e5 },
  { screen: 1, control: "picture", params: { pictures: ["01c0ffee5a1e0000", "02c0ffee5a1e0000", "03c0ffee5a1e0000"], seconds: 30 }, updatedAt: now - 9e5 },
  { screen: 2, control: "analogClock", params: { clockFace: "classic" }, updatedAt: now - 9e5, clockFaceHeld: null },
  { screen: 3, control: "weather", params: { location: "Chicago", units: "C" }, updatedAt: now - 9e5 },
  { screen: 4, control: "custom", params: { ...status }, updatedAt: now - 9e5 },
];
if (FEED_STATES) {
  screens[3] = { screen: 3, control: "gauge", params: gauge("sys.cpu", "CPU"), updatedAt: now - 9e5 };
  screens[4] = { screen: 4, control: "gauge", params: gauge("game.fps", "FPS"), updatedAt: now - 9e5 };
}

const capabilities: Capabilities = {
  controls: [
    "blank",
    "time",
    "analogClock",
    "gauge",
    "sysMonitor",
    "weather",
    "ticker",
    "custom",
    "screensaver",
    "countdown",
    "makapix",
    "picture",
    "giphy",
    "claudeUsage",
  ],
  screensaverEffects: ["planets", "starfield", "matrix", "bubbles"],
  transitions: ["random", "none", "crossfade", "slide", "wipe"],
  clockFaces: { fileVersion: 1, builtIn: ["classic", "minimal", "nixie"] },
  pictures: { maxBytes: 1_048_576, width: 240, height: 240, formats: ["jpeg", "png", "gif"] },
  widgets: [
    { name: "OrbIt", showing: true, faces: null },
    { name: "Clock", showing: false, faces: ["normal", "nixie", "custom"] },
  ],
};

const system: SystemInfo = {
  hostname: HOSTNAME,
  ip: HOST,
  mac: "24:6F:28:3F:11:9C",
  ssid: "home",
  rssi: -46,
  uptimeSeconds: 6240,
  freeHeap: 131_000,
  minFreeHeap: 98_000,
  firmwareBuilt: "Nov 28 2026 21:14:02",
  firmwareCommit: "a41c9e2",
  widget: "OrbIt",
  firmware: "Orbit Station 0.3.0",
};

const profiles: Profile[] = [
  { id: "p1", name: "Desk", createdAt: now - 8e8, slots: screens.map(({ screen, control, params }) => ({ screen, control, params })) },
  {
    id: "p2",
    name: "Gaming",
    createdAt: now - 5e8,
    slots: [
      { screen: 0, control: "sysMonitor", params: {} },
      { screen: 1, control: "gauge", params: { feed: "sys.gpu" } },
      { screen: 2, control: "time", params: {} },
      { screen: 3, control: "claudeUsage", params: {} },
      { screen: 4, control: "screensaver", params: { effect: "starfield" } },
    ],
  },
  {
    id: "p3",
    name: "Night",
    createdAt: now - 2e8,
    slots: [
      { screen: 0, control: "analogClock", params: {} },
      { screen: 1, control: "blank", params: {} },
      { screen: 2, control: "screensaver", params: { effect: "planets" } },
      { screen: 3, control: "blank", params: {} },
      { screen: 4, control: "time", params: {} },
    ],
  },
];

const drawings: SavedDrawing[] = [
  { id: "d1", name: "Status", createdAt: now - 3e7, drawing: status },
  {
    id: "d2",
    name: "On air",
    createdAt: now - 6e7,
    drawing: {
      background: "maroon",
      data: [{ type: "text", x: 120, y: 120, text: "ON AIR", font: 4, size: 2, color: "white", alignment: "center" }],
    },
  },
  {
    id: "d3",
    name: "Do not disturb",
    createdAt: now - 9e7,
    drawing: {
      background: "black",
      data: [
        { type: "circle", x: 120, y: 120, radius: 90, color: "red", filled: 1 },
        { type: "rectangle", x: 60, y: 108, width: 120, height: 24, color: "white", filled: 1 },
      ],
    },
  },
];

const clockFaces: SavedClockFace[] = [
  { id: "c1", name: "Brass", createdAt: now - 4e7, recipe: {} },
  { id: "c2", name: "Station", createdAt: now - 7e7, recipe: {} },
];

const pictures: LibraryPicture[] = ["Lake", "Dog", "Garden", "Kids", "Mountains", "Cat"].map((name, i) => ({
  hash: `${(i + 1).toString(16).padStart(2, "0")}c0ffee5a1e0000`,
  name,
  format: "png",
  bytes: 38_000 + i * 4100,
  frames: 1,
  addedAt: now - i * 1e7,
}));

const pictureColors = ["#5b7fa6", "#a67c52", "#5e8c4a", "#b85c7a", "#7a8696", "#c19a4b"];

function feeds(): Feed[] {
  const t = Date.now();
  const wobble = (base: number, span: number) => Math.round(base + Math.sin(t / 4000 + base) * span);
  return [
    { id: "sys.cpu", value: wobble(24, 10), label: "CPU", min: 0, max: 100, source: "builtin", updatedAt: t },
    { id: "sys.gpu", value: wobble(12, 8), label: "GPU", min: 0, max: 100, source: "builtin", updatedAt: t },
    { id: "sys.gpuTemp", value: wobble(44, 3), label: "GPU °C", min: 20, max: 95, source: "builtin", updatedAt: t },
    { id: "sys.ram", value: wobble(41, 2), label: "RAM", min: 0, max: 100, source: "builtin", updatedAt: t },
    { id: "claude.session", value: 37, label: "Session", min: 0, max: 100, source: "external", updatedAt: t - 40_000 },
    // Reset times, in Unix seconds with no label, as Claude Code's status line posts them.
    { id: "claude.sessionResetsAt", value: Math.floor(now / 1000) + 2 * 3600 + 41 * 60, source: "external", updatedAt: t - 40_000 },
    { id: "claude.weekResetsAt", value: Math.floor(now / 1000) + 3 * 86400 + 6 * 3600, source: "external", updatedAt: t - 40_000 },
    {
      id: "claude.week",
      value: 18,
      label: "Week",
      min: 0,
      max: 100,
      source: "external",
      updatedAt: FEED_STATES ? t - 4 * 60_000 - 12_000 : t - 40_000,
    },
  ];
}

// A stand-in photo for each library picture: a little landscape drawn on a
// canvas in that picture's colour, as PNG bytes like the real files.
async function pictureBytes(hash: string): Promise<ArrayBuffer> {
  const i = Math.max(0, pictures.findIndex((p) => p.hash === hash));
  const canvas = new OffscreenCanvas(240, 240);
  const g = canvas.getContext("2d")!;
  g.fillStyle = pictureColors[i % pictureColors.length];
  g.fillRect(0, 0, 240, 240);
  g.fillStyle = "rgba(243,230,196,.85)";
  g.beginPath();
  g.arc(150 - i * 12, 80, 30, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "rgba(0,0,0,.35)";
  g.beginPath();
  g.moveTo(0, 240);
  g.lineTo(70 + i * 8, 130);
  g.lineTo(140, 200);
  g.lineTo(190, 150 + i * 4);
  g.lineTo(240, 210);
  g.lineTo(240, 240);
  g.fill();
  return (await canvas.convertToBlob({ type: "image/png" })).arrayBuffer();
}

const MOCK_ART = {
  postId: 3554,
  owner: "m o n s t e r",
  url: "https://vault.makapix.club/35/02/ea1e26bc-661e-4f7f-ab40-93d2a3a9b36f.webp",
  width: 16,
  height: 16,
};

function slotsFrom(input: { screen: number; control: string; params: Record<string, unknown> }[]) {
  const t = Date.now();
  for (const s of input) {
    // giphy and makapix screens report what they have up, as the orb does.
    const params =
      s.control === "giphy"
        ? { ...s.params, gif: { id: "S5N4RyUPhIhuYgdMiB", title: "Oprah Giveaway" } }
        : s.control === "makapix"
          ? { ...s.params, art: MOCK_ART }
          : s.params;
    screens = screens.map((old) => (old.screen === s.screen ? { screen: s.screen, control: s.control, params, updatedAt: t } : old));
  }
  return screens;
}

export function installTauriMock(): void {
  const params = new URLSearchParams(location.search);
  const connected = params.get("mock") !== "disconnected";
  const theme = params.get("theme");

  // The connect screen reconnects to the last-used orb on its own when the
  // scan finds it; seeding that is what lands `?mock` connected.
  if (connected) {
    localStorage.setItem("orbit-device", JSON.stringify({ state: { host: HOST, hostname: HOSTNAME }, version: 0 }));
  } else {
    localStorage.removeItem("orbit-device");
  }
  // `&accent=<oak|slate|sage|plum|graphite|cyan>` picks the accent too.
  const accent = params.get("accent");
  if (theme === "dark" || theme === "light" || accent) {
    const saved = JSON.parse(localStorage.getItem("orbit-theme") ?? "{}");
    const state = { ...(saved.state ?? {}) };
    if (theme === "dark" || theme === "light") state.mode = theme;
    if (accent) state.accent = accent;
    localStorage.setItem("orbit-theme", JSON.stringify({ state, version: accent ? 2 : (saved.version ?? 0) }));
  }

  // `&window=flyout` shows the tray flyout instead of the main window.
  mockWindows(params.get("window") === "flyout" ? "flyout" : "main");
  mockIPC(
    (cmd, args) => {
      const a = (args ?? {}) as Record<string, unknown>;
      switch (cmd) {
        case "discover_devices":
          return [{ name: "Orbit Station", hostname: HOSTNAME, ip: HOST, port: 80, address: HOST }];
        case "connect_device":
        case "get_screens":
          return screens;
        case "disconnect_device":
          return null;
        case "get_capabilities":
          return capabilities;
        case "get_system":
          return system;
        case "get_screen":
          return screens[a.n as number];
        case "apply_layout":
          return slotsFrom(a.slots as ScreenSlot[]);
        case "apply_screen":
          return slotsFrom([{ screen: a.n as number, ...(a.slot as { control: string; params: Record<string, unknown> }) }])[a.n as number];
        case "refresh_ticker":
        case "countdown_action":
          return screens[a.n as number];
        case "press_button":
          return { button: a.button, press: a.press, widget: "OrbIt" };
        case "list_profiles":
          return profiles;
        case "save_profile": {
          const p = { id: `p${profiles.length + 1}`, name: a.name as string, createdAt: Date.now(), slots: a.slots as Profile["slots"] };
          profiles.push(p);
          return p;
        }
        case "update_profile":
          return profiles.find((p) => p.id === a.id);
        case "list_pictures":
          return pictures;
        case "read_picture":
        case "read_picture_original":
          return pictureBytes(a.hash as string);
        case "list_orb_pictures":
          return {
            pictures: pictures.slice(0, 3).map((p) => ({ hash: p.hash, bytes: p.bytes, inUse: true })),
            bytes: 126_000,
            roomBytes: 900_000,
            maxBytes: 1_048_576,
          };
        case "list_clock_faces":
          return clockFaces;
        case "list_drawings":
          return drawings;
        case "save_drawing":
        case "update_drawing": {
          const d = { id: (a.id as string) ?? `d${drawings.length + 1}`, name: a.name as string, createdAt: Date.now(), drawing: a.drawing };
          const i = drawings.findIndex((x) => x.id === d.id);
          if (i >= 0) drawings[i] = d;
          else drawings.push(d);
          return d;
        }
        case "list_feeds":
          return feeds();
        case "feed_server_status":
          return { port: 47800, listening: true, error: null };
        case "gpu_monitoring_available":
          return true;
        case "data_folder":
          return "C:\\Users\\you\\AppData\\Roaming\\orbit-command-center";
        default:
          return null;
      }
    },
    { shouldMockEvents: true },
  );

  // `&click=<selector>|<selector>` clicks through to a state once the app
  // is up (each waits for its element), for screenshots of more than the
  // first screen.
  // `&pending=<screen>` first adds a picture to that screen's slideshow as
  // a change not applied yet, so pending states can be captured anywhere.
  const clicks = (params.get("click") ?? "").split("|").filter(Boolean);
  const pending = params.get("pending");
  void (async () => {
    // The real flyout takes its connection from the main window; on its own
    // in a browser it connects for itself.
    if (params.get("window") === "flyout" && connected) {
      const { useDeviceStore } = await import("../stores/deviceStore");
      const { useLayoutDraftStore } = await import("../stores/layoutDraftStore");
      const slots = await useDeviceStore.getState().connect(HOST, HOSTNAME);
      useLayoutDraftStore.getState().syncFromDevice(slots);
    }
    if (pending !== null) {
      const { useLayoutDraftStore } = await import("../stores/layoutDraftStore");
      const n = Number(pending);
      for (let tries = 0; tries < 50 && !useLayoutDraftStore.getState().draft[n]; tries++) {
        await new Promise((r) => setTimeout(r, 100));
      }
      useLayoutDraftStore.getState().replaceDraftSlot(
        n,
        FEED_STATES
          ? { control: "gauge", params: gauge("sys.gpu", "GPU") }
          : {
              control: "picture",
              params: { pictures: [pictures[3].hash], seconds: 30, order: "list", transition: "random" },
            },
      );
    }
    for (const selector of clicks) {
      let el: HTMLElement | null = null;
      for (let tries = 0; tries < 50 && !el; tries++) {
        el = document.querySelector<HTMLElement>(selector);
        if (!el) await new Promise((r) => setTimeout(r, 100));
      }
      el?.click();
      await new Promise((r) => setTimeout(r, 120));
    }
  })();

  // The heartbeat's live status and the feed pusher's changes, as the Rust
  // side sends them.
  setInterval(() => {
    void emit("device://system", { ...system, uptimeSeconds: system.uptimeSeconds + Math.round((Date.now() - now) / 1000) });
    void emit("feeds://changed", feeds());
  }, 3000);
}
